/// <reference lib="webworker" />

import {
  MODEL_LABELS,
  type ModelVersionsConfig,
} from '@mahjong/model-assets';
import {
  parseYoloOutput,
  type LetterboxTransform,
  type TileDetection,
  type YoloPostprocessOptions,
} from '@mahjong/vision-core';
import {
  float16ToFloat32Array,
  float32ToFloat16Array,
} from './onnxPreprocess.js';

/** Worker へのリクエストメッセージ */
export type OnnxWorkerRequest =
  | {
      readonly type: 'init';
      readonly id: number;
      readonly modelBaseUrl: string;
      readonly versions: ModelVersionsConfig;
    }
  | {
      readonly type: 'infer';
      readonly id: number;
      readonly modelBaseUrl: string;
      readonly versions: ModelVersionsConfig;
      readonly tensorBuffer: ArrayBuffer;
      readonly dims: readonly [1, 3, number, number];
      readonly transform: LetterboxTransform;
      readonly imageAspectRatio: number;
      readonly postprocessOptions?: YoloPostprocessOptions;
    }
  | {
      readonly type: 'dispose';
      readonly id: number;
    };

/** Worker からのレスポンスメッセージ */
export type OnnxWorkerResponse =
  | {
      readonly type: 'init_ok';
      readonly id: number;
      readonly backend: 'webgpu' | 'wasm';
      readonly variant: 'fp16' | 'fp32';
    }
  | {
      readonly type: 'infer_ok';
      readonly id: number;
      readonly detections: readonly TileDetection[];
      readonly backend: 'webgpu' | 'wasm';
      readonly inferenceTimeMs: number;
    }
  | {
      readonly type: 'dispose_ok';
      readonly id: number;
    }
  | {
      readonly type: 'error';
      readonly id: number;
      readonly code: 'MODEL_NOT_FOUND' | 'INFERENCE_FAILED';
      readonly message: string;
    };

type OrtModule = typeof import('onnxruntime-web');
type OrtSession = Awaited<ReturnType<OrtModule['InferenceSession']['create']>>;

let ortModule: OrtModule | null = null;
let session: OrtSession | null = null;
let activeBackend: 'webgpu' | 'wasm' = 'wasm';
let activeVariant: 'fp16' | 'fp32' = 'fp32';

async function loadOrt(): Promise<OrtModule> {
  if (ortModule === null) {
    ortModule = await import('onnxruntime-web');
    // Web Worker 内のシングルスレッド WASM 設定（COOP/COEP 未設定の静的ホスティングでも安定動作）
    if (ortModule.env?.wasm !== undefined) {
      ortModule.env.wasm.numThreads = 1;
    }
  }
  return ortModule;
}

async function hasWebGpuInWorker(): Promise<boolean> {
  try {
    const nav = globalThis.navigator as Navigator & {
      gpu?: { requestAdapter(): Promise<unknown | null> };
    };
    if (!nav?.gpu || typeof nav.gpu.requestAdapter !== 'function') {
      return false;
    }
    const adapter = await nav.gpu.requestAdapter();
    return adapter !== null;
  } catch {
    return false;
  }
}

function getModelCacheName(modelVersion: string): string {
  return `mahjong-onnx-models-${modelVersion}`;
}

async function fetchModelBytes(
  url: string,
  modelVersion: string,
): Promise<Uint8Array> {
  let response: Response | undefined;
  let cache: Cache | null = null;
  let hitCache = false;

  // Cache API に事前キャッシュ済みのモデルがあればオフラインでも即時取得する
  if (typeof caches !== 'undefined') {
    try {
      cache = await caches.open(getModelCacheName(modelVersion));
      response = await cache.match(url);
      hitCache = response !== undefined;
    } catch {
      // Cache API 利用不可時は通常 fetch へフォールバック
      cache = null;
    }
  }

  if (response === undefined) {
    response = await fetch(url);
  }

  if (!response.ok) {
    throw new Error(`MODEL_NOT_FOUND:${response.status}:${url}`);
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.toLowerCase().includes('text/html')) {
    throw new Error(`MODEL_NOT_FOUND:HTML_FALLBACK:${url}`);
  }

  const buffer = await response.arrayBuffer();
  if (buffer.byteLength < 64) {
    throw new Error(`MODEL_NOT_FOUND:EMPTY:${url}`);
  }

  const head = new Uint8Array(buffer, 0, Math.min(16, buffer.byteLength));
  // HTML タグ（'<'）で始まる場合は SPA フォールバックとみなす
  if (head[0] === 0x3c) {
    throw new Error(`MODEL_NOT_FOUND:HTML_BODY:${url}`);
  }

  // プリフェッチ完了前の初回オンデマンド取得時も同一バージョンキャッシュへ保存する
  if (!hitCache && cache !== null) {
    try {
      await cache.put(
        url,
        new Response(buffer.slice(0), {
          status: 200,
          headers: {
            'content-type': 'application/octet-stream',
            'content-length': String(buffer.byteLength),
          },
        }),
      );
    } catch {
      // キャッシュ書き込み不可環境でも推論自体は継続する
    }
  }

  return new Uint8Array(buffer);
}

async function ensureSession(
  modelBaseUrl: string,
  versions: ModelVersionsConfig,
): Promise<{ backend: 'webgpu' | 'wasm'; variant: 'fp16' | 'fp32' }> {
  if (session !== null) {
    return { backend: activeBackend, variant: activeVariant };
  }

  const ort = await loadOrt();
  const base = modelBaseUrl.replace(/\/+$/, '');
  const webgpuSupported = await hasWebGpuInWorker();

  // WebGPU + FP16 を優先試行し、失敗または非対応時は WASM + FP32 へ自動フォールバック
  if (webgpuSupported) {
    const fp16Url = `${base}/${versions.variants.fp16.filename}`;
    try {
      const bytes = await fetchModelBytes(fp16Url, versions.modelVersion);
      session = await ort.InferenceSession.create(bytes, {
        executionProviders: ['webgpu'],
      });
      activeBackend = 'webgpu';
      activeVariant = 'fp16';
      return { backend: activeBackend, variant: activeVariant };
    } catch {
      // FP16 または WebGPU 初期化に失敗した場合は WASM + FP32 へ安全にフォールバック
    }
  }

  const fp32Url = `${base}/${versions.variants.fp32.filename}`;
  const bytes = await fetchModelBytes(fp32Url, versions.modelVersion);
  session = await ort.InferenceSession.create(bytes, {
    executionProviders: ['wasm'],
  });
  activeBackend = 'wasm';
  activeVariant = 'fp32';
  return { backend: activeBackend, variant: activeVariant };
}

function resolveTensorName(
  preferred: string,
  available: readonly string[],
): string {
  if (available.includes(preferred)) {
    return preferred;
  }
  return available[0] ?? preferred;
}

self.onmessage = async (event: MessageEvent<OnnxWorkerRequest>) => {
  const req = event.data;

  try {
    if (req.type === 'init') {
      const info = await ensureSession(req.modelBaseUrl, req.versions);
      const res: OnnxWorkerResponse = {
        type: 'init_ok',
        id: req.id,
        backend: info.backend,
        variant: info.variant,
      };
      self.postMessage(res);
      return;
    }

    if (req.type === 'dispose') {
      if (session !== null) {
        await session.release();
        session = null;
      }
      const res: OnnxWorkerResponse = { type: 'dispose_ok', id: req.id };
      self.postMessage(res);
      return;
    }

    if (req.type === 'infer') {
      const start = performance.now();
      await ensureSession(req.modelBaseUrl, req.versions);
      const ort = await loadOrt();
      if (session === null) {
        throw new Error('推論セッションを初期化できませんでした。');
      }

      const activeVariantMeta = req.versions.variants[activeVariant];
      const inputName = resolveTensorName(
        activeVariantMeta.inputName ?? req.versions.preprocess.inputTensorName,
        session.inputNames,
      );
      const outputName = resolveTensorName(
        activeVariantMeta.outputName ?? req.versions.preprocess.outputTensorName,
        session.outputNames,
      );

      const inputDataF32 = new Float32Array(req.tensorBuffer);
      const dims = [...req.dims];

      // 入出力 ort.Tensor を finally で確実に解放（iOS Safari メモリ対策）
      let inputTensor: InstanceType<OrtModule['Tensor']> | null = null;
      let outputs: Record<string, InstanceType<OrtModule['Tensor']>> | null =
        null;

      try {
        try {
          inputTensor = new ort.Tensor('float32', inputDataF32, dims);
          outputs = await session.run({ [inputName]: inputTensor });
        } catch (firstErr) {
          // モデルが float16 入力を厳密要求する場合のみ自動リトライ
          const msg = firstErr instanceof Error ? firstErr.message : '';
          if (msg.toLowerCase().includes('float16')) {
            inputTensor?.dispose();
            inputTensor = null;
            inputTensor = new ort.Tensor(
              'float16',
              float32ToFloat16Array(inputDataF32),
              dims,
            );
            outputs = await session.run({ [inputName]: inputTensor });
          } else {
            throw firstErr;
          }
        }

        const outputTensor =
          outputs[outputName] ?? Object.values(outputs)[0];
        if (outputTensor === undefined) {
          throw new Error('推論出力テンソルが見つかりませんでした。');
        }

        const rawOutput =
          outputTensor.data instanceof Float32Array
            ? outputTensor.data
            : outputTensor.data instanceof Uint16Array
              ? float16ToFloat32Array(outputTensor.data)
              : Float32Array.from(outputTensor.data as ArrayLike<number>);

        const detections = parseYoloOutput(rawOutput, req.transform, {
          labels: MODEL_LABELS,
          ...(req.versions.postprocess !== undefined
            ? {
                confidenceThreshold:
                  req.versions.postprocess.defaultConfidenceThreshold,
                iouThreshold: req.versions.postprocess.defaultIouThreshold,
              }
            : {}),
          ...req.postprocessOptions,
        });

        const res: OnnxWorkerResponse = {
          type: 'infer_ok',
          id: req.id,
          detections,
          backend: activeBackend,
          inferenceTimeMs: Math.max(1, Math.round(performance.now() - start)),
        };
        self.postMessage(res);
      } finally {
        inputTensor?.dispose();
        if (outputs !== null) {
          for (const tensor of Object.values(outputs)) {
            tensor?.dispose();
          }
        }
      }
    }
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const isNotFound = rawMsg.startsWith('MODEL_NOT_FOUND:');
    const res: OnnxWorkerResponse = {
      type: 'error',
      id: req.id,
      code: isNotFound ? 'MODEL_NOT_FOUND' : 'INFERENCE_FAILED',
      message: rawMsg,
    };
    self.postMessage(res);
  }
};
