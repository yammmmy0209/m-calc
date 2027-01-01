import {
  MODEL_LABELS,
  MODEL_VERSIONS,
  type ModelVersionsConfig,
} from '@mahjong/model-assets';
import {
  parseYoloOutput,
  type DetectionResult,
  type YoloPostprocessOptions,
} from '@mahjong/vision-core';
import {
  DetectorError,
  type CapturedImage,
  type WebTileDetector,
} from './detectorTypes.js';
import {
  float16ToFloat32Array,
  float32ToFloat16Array,
  preprocessCapturedImageForOnnx,
} from './onnxPreprocess.js';
import type {
  OnnxWorkerRequest,
  OnnxWorkerResponse,
} from './onnxWorker.js';

/** テスト差し替え・メモリ解放検証用の最小 ONNX テンソル抽象 */
export interface DisposableTensor {
  readonly type: string;
  readonly dims: readonly number[];
  readonly data: Float32Array | Uint16Array | ArrayLike<number>;
  dispose(): void;
}

/** テスト差し替え用の最小 ONNX 推論セッション抽象 */
export interface OnnxSessionLike {
  readonly inputNames: readonly string[];
  readonly outputNames: readonly string[];
  run(
    feeds: Record<string, DisposableTensor>,
  ): Promise<Record<string, DisposableTensor>>;
  release?(): Promise<void> | void;
}

/** セッション・テンソル生成ファクトリ（既定は onnxruntime-web を動的ロード） */
export interface OnnxRuntimeAdapter {
  createSession(
    modelBytes: Uint8Array,
    provider: 'webgpu' | 'wasm',
  ): Promise<OnnxSessionLike>;
  createTensor(
    type: 'float32' | 'float16',
    data: Float32Array | Uint16Array,
    dims: readonly number[],
  ): DisposableTensor;
}

/** OnnxWebTileDetector の初期化オプション */
export interface OnnxWebTileDetectorOptions {
  /** モデル配置ベース URL（既定: `${BASE_URL}models`） */
  readonly modelBaseUrl?: string;
  /** versions.json メタデータ（既定: `@mahjong/model-assets` の MODEL_VERSIONS） */
  readonly versions?: ModelVersionsConfig;
  /** Web Worker を利用するか（既定: ブラウザで Worker 利用可能かつカスタムランタイム未指定時 true） */
  readonly useWorker?: boolean;
  /** WebGPU 利用可否チェック関数の差し替え（テスト用） */
  readonly checkWebGpuSupport?: () => Promise<boolean>;
  /** モデルバイト列取得関数の差し替え（テスト用） */
  readonly fetchModelBytes?: (url: string) => Promise<Uint8Array>;
  /** ONNX Runtime アダプターの差し替え（テスト用） */
  readonly runtimeAdapter?: OnnxRuntimeAdapter;
  /** YOLO 後処理オプション */
  readonly postprocessOptions?: YoloPostprocessOptions;
}

/** モデルファイル用 Cache API 名（versions.json の modelVersion に連動） */
export function getModelCacheName(
  modelVersion: string = MODEL_VERSIONS.modelVersion,
): string {
  return `mahjong-onnx-models-${modelVersion}`;
}

/** 現在の環境で WebGPU が利用可能かを安全に判定する */
export async function detectWebGpuSupport(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined') {
      return false;
    }
    const nav = navigator as Navigator & {
      gpu?: { requestAdapter(): Promise<unknown | null> };
    };
    if (!nav.gpu || typeof nav.gpu.requestAdapter !== 'function') {
      return false;
    }
    const adapter = await nav.gpu.requestAdapter();
    return adapter !== null;
  } catch {
    return false;
  }
}

/** 選択された実行バックエンドに対応するモデルバリアントを versions.json から取得する */
export function selectModelVariant(
  webgpuSupported: boolean,
  versions: ModelVersionsConfig = MODEL_VERSIONS,
): {
  readonly backend: 'webgpu' | 'wasm';
  readonly variantKey: 'fp16' | 'fp32';
  readonly filename: string;
} {
  if (webgpuSupported) {
    return {
      backend: 'webgpu',
      variantKey: 'fp16',
      filename: versions.variants.fp16.filename,
    };
  }
  return {
    backend: 'wasm',
    variantKey: 'fp32',
    filename: versions.variants.fp32.filename,
  };
}

/**
 * モデルファイルを取得し、404 や SPA HTML フォールバックを検出して安全にエラー化する
 */
export async function fetchModelBytesWithValidation(
  url: string,
  modelVersion: string = MODEL_VERSIONS.modelVersion,
  fetchImpl: typeof fetch = fetch,
): Promise<Uint8Array> {
  let response: Response | undefined;
  let cache: Cache | null = null;
  let hitCache = false;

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
    try {
      response = await fetchImpl(url);
    } catch (err) {
      throw createModelNotFoundError(url, err);
    }
  }

  if (!response.ok) {
    throw createModelNotFoundError(`${url} (HTTP ${response.status})`);
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.toLowerCase().includes('text/html')) {
    throw createModelNotFoundError(`${url} (HTML fallback detected)`);
  }

  const buffer = await response.arrayBuffer();
  if (buffer.byteLength < 64) {
    throw createModelNotFoundError(`${url} (empty model file)`);
  }

  const head = new Uint8Array(buffer, 0, Math.min(16, buffer.byteLength));
  if (head[0] === 0x3c) {
    throw createModelNotFoundError(`${url} (HTML body detected)`);
  }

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

function createModelNotFoundError(
  detail: string,
  cause?: unknown,
): DetectorError {
  return new DetectorError(
    'MODEL_NOT_FOUND',
    'AI 認識モデルがまだ準備できていません',
    `ONNX モデルを読み込めませんでした（${detail}）。`,
    '「手動で牌を選ぶ」からそのまま点数計算できます。学習済み .onnx ファイルを配置するとカメラ認識が使えます。',
    cause !== undefined ? { cause } : undefined,
  );
}

function createInferenceFailedError(
  detail: string,
  cause?: unknown,
): DetectorError {
  return new DetectorError(
    'INFERENCE_FAILED',
    '写真の読み取りに失敗しました',
    `AI 推論中にエラーが発生しました（${detail}）。`,
    '明るい場所でもう一度撮影するか、「手動で牌を選ぶ」から手牌を入力してください。',
    cause !== undefined ? { cause } : undefined,
  );
}

function resolveDefaultModelBaseUrl(): string {
  const base =
    typeof import.meta !== 'undefined' &&
    import.meta.env !== undefined &&
    typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}models`;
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

async function createDefaultOrtRuntimeAdapter(): Promise<OnnxRuntimeAdapter> {
  const ort = await import('onnxruntime-web');
  if (ort.env?.wasm !== undefined) {
    ort.env.wasm.numThreads = 1;
  }
  return {
    async createSession(modelBytes, provider) {
      const session = await ort.InferenceSession.create(modelBytes, {
        executionProviders: [provider],
      });
      return {
        inputNames: session.inputNames,
        outputNames: session.outputNames,
        run: (feeds) =>
          session.run(
            feeds as unknown as Record<string, InstanceType<typeof ort.Tensor>>,
          ) as unknown as Promise<Record<string, DisposableTensor>>,
        release: () => session.release(),
      };
    },
    createTensor(type, data, dims) {
      return new ort.Tensor(type, data, [...dims]) as unknown as DisposableTensor;
    },
  };
}

/**
 * ブラウザ内 ONNX Runtime Web 牌検出器（SPEC v1.1 §5.3 / M3）
 * - packages/model-assets/versions.json から入力サイズ・余白色・入出力テンソル名を動的参照
 * - WebGPU + FP16 優先、非対応・失敗時は WASM + FP32 へ自動フォールバック
 * - ブラウザ実行時は Web Worker でメインスレッドをブロックせずに推論
 * - finally ブロックで ort.Tensor / ImageBitmap / 一時 Canvas を確実に解放
 */
export class OnnxWebTileDetector implements WebTileDetector {
  readonly name = 'OnnxWebTileDetector';
  readonly mode = 'onnx' as const;

  private readonly modelBaseUrl: string;
  private readonly versions: ModelVersionsConfig;
  private readonly useWorker: boolean;
  private readonly checkWebGpuSupport: () => Promise<boolean>;
  private readonly fetchModelBytesFn: (url: string) => Promise<Uint8Array>;
  private readonly customRuntimeAdapter?: OnnxRuntimeAdapter;
  private readonly postprocessOptions?: YoloPostprocessOptions;

  private runtimeAdapter: OnnxRuntimeAdapter | null = null;
  private session: OnnxSessionLike | null = null;
  private activeBackend: 'webgpu' | 'wasm' = 'wasm';
  private activeVariant: 'fp16' | 'fp32' = 'fp32';

  private worker: Worker | null = null;
  private nextRequestId = 1;
  private readonly pendingRequests = new Map<
    number,
    {
      resolve: (res: OnnxWorkerResponse) => void;
      reject: (err: unknown) => void;
    }
  >();

  constructor(options: OnnxWebTileDetectorOptions = {}) {
    this.modelBaseUrl = (
      options.modelBaseUrl ?? resolveDefaultModelBaseUrl()
    ).replace(/\/+$/, '');
    this.versions = options.versions ?? MODEL_VERSIONS;
    this.checkWebGpuSupport =
      options.checkWebGpuSupport ?? detectWebGpuSupport;
    this.fetchModelBytesFn =
      options.fetchModelBytes ??
      ((url) =>
        fetchModelBytesWithValidation(url, this.versions.modelVersion));
    this.customRuntimeAdapter = options.runtimeAdapter;
    this.postprocessOptions = options.postprocessOptions;

    // カスタムランタイム（テスト等）指定時は直接モード、ブラウザ標準実行時は Worker を優先
    const canUseWorker =
      typeof Worker !== 'undefined' && this.customRuntimeAdapter === undefined;
    this.useWorker = options.useWorker ?? canUseWorker;
  }

  /** 現在アクティブな実行バックエンド（webgpu / wasm）を返す */
  getActiveBackend(): 'webgpu' | 'wasm' {
    return this.activeBackend;
  }

  /** 現在選択されているモデル精度バリアント（fp16 / fp32）を返す */
  getActiveVariant(): 'fp16' | 'fp32' {
    return this.activeVariant;
  }

  async initialize(): Promise<void> {
    if (this.useWorker) {
      const res = await this.sendWorkerRequest({
        type: 'init',
        id: this.nextRequestId++,
        modelBaseUrl: this.modelBaseUrl,
        versions: this.versions,
      });
      if (res.type === 'init_ok') {
        this.activeBackend = res.backend;
        this.activeVariant = res.variant;
      }
      return;
    }

    await this.ensureDirectSession();
  }

  async detect(image: CapturedImage): Promise<DetectionResult> {
    const start = performance.now();

    // 1. versions.json の入力サイズ・余白色を使ってレターボックス前処理
    //    （ImageBitmap と一時 Canvas は preprocessCapturedImageForOnnx 内の finally で解放済み）
    const preprocessed = await preprocessCapturedImageForOnnx(
      image,
      this.versions.preprocess,
    );

  if (this.useWorker) {
      // 前処理で新規生成された専用 ArrayBuffer の場合はコピーせず直接 Transferable 転送する
      const tensorBuffer: ArrayBuffer =
        preprocessed.tensorData.byteOffset === 0 &&
        preprocessed.tensorData.byteLength ===
          preprocessed.tensorData.buffer.byteLength &&
        preprocessed.tensorData.buffer instanceof ArrayBuffer
          ? preprocessed.tensorData.buffer
          : preprocessed.tensorData.slice().buffer;
      const res = await this.sendWorkerRequest(
        {
          type: 'infer',
          id: this.nextRequestId++,
          modelBaseUrl: this.modelBaseUrl,
          versions: this.versions,
          tensorBuffer,
          dims: preprocessed.dims,
          transform: preprocessed.transform,
          imageAspectRatio: image.aspectRatio,
          ...(this.postprocessOptions !== undefined
            ? { postprocessOptions: this.postprocessOptions }
            : {}),
        },
        [tensorBuffer],
      );

      if (res.type === 'infer_ok') {
        this.activeBackend = res.backend;
        return {
          detections: res.detections,
          imageAspectRatio: image.aspectRatio,
          inferenceTimeMs: res.inferenceTimeMs,
          backend: res.backend,
        };
      }
      throw createInferenceFailedError('Worker から予期しない応答を受け取りました。');
    }

    // 直接実行パス（Worker 非対応環境・Vitest 結合テスト用）
    await this.ensureDirectSession();
    const session = this.session;
    const runtime = this.runtimeAdapter;
    if (session === null || runtime === null) {
      throw createInferenceFailedError('推論セッションが未初期化です。');
    }

    const activeVariantMeta = this.versions.variants[this.activeVariant];
    const inputName = resolveTensorName(
      activeVariantMeta.inputName ?? this.versions.preprocess.inputTensorName,
      session.inputNames,
    );
    const outputName = resolveTensorName(
      activeVariantMeta.outputName ?? this.versions.preprocess.outputTensorName,
      session.outputNames,
    );

    let inputTensor: DisposableTensor | null = null;
    let outputs: Record<string, DisposableTensor> | null = null;

    try {
      try {
        inputTensor = runtime.createTensor(
          'float32',
          preprocessed.tensorData,
          preprocessed.dims,
        );
        outputs = await session.run({ [inputName]: inputTensor });
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : '';
        if (msg.toLowerCase().includes('float16')) {
          inputTensor?.dispose();
          inputTensor = null;
          inputTensor = runtime.createTensor(
            'float16',
            float32ToFloat16Array(preprocessed.tensorData),
            preprocessed.dims,
          );
          outputs = await session.run({ [inputName]: inputTensor });
        } else {
          throw firstErr;
        }
      }

      const outputTensor = outputs[outputName] ?? Object.values(outputs)[0];
      if (outputTensor === undefined) {
        throw createInferenceFailedError('推論出力テンソルが空でした。');
      }

      const rawOutput =
        outputTensor.data instanceof Float32Array
          ? outputTensor.data
          : outputTensor.data instanceof Uint16Array
            ? float16ToFloat32Array(outputTensor.data)
            : Float32Array.from(outputTensor.data as ArrayLike<number>);

      const detections = parseYoloOutput(rawOutput, preprocessed.transform, {
        labels: MODEL_LABELS,
        ...(this.versions.postprocess !== undefined
          ? {
              confidenceThreshold:
                this.versions.postprocess.defaultConfidenceThreshold,
              iouThreshold: this.versions.postprocess.defaultIouThreshold,
            }
          : {}),
        ...this.postprocessOptions,
      });

      return {
        detections,
        imageAspectRatio: image.aspectRatio,
        inferenceTimeMs: Math.max(1, Math.round(performance.now() - start)),
        backend: this.activeBackend,
      };
    } catch (err) {
      if (err instanceof DetectorError) {
        throw err;
      }
      const detail = err instanceof Error ? err.message : String(err);
      throw createInferenceFailedError(detail, err);
    } finally {
      // iOS Safari メモリ対策：使用済み ort.Tensor を確実に解放
      inputTensor?.dispose();
      if (outputs !== null) {
        for (const tensor of Object.values(outputs)) {
          tensor?.dispose();
        }
      }
    }
  }

  async dispose(): Promise<void> {
    if (this.worker !== null) {
      try {
        await this.sendWorkerRequest({
          type: 'dispose',
          id: this.nextRequestId++,
        });
      } catch {
        // 終了時のエラーは無視して確実に Worker を破棄する
      } finally {
        this.worker.terminate();
        this.worker = null;
        this.pendingRequests.clear();
      }
    }

    if (this.session !== null) {
      await this.session.release?.();
      this.session = null;
    }
  }

  private async ensureDirectSession(): Promise<void> {
    if (this.session !== null) {
      return;
    }

    if (this.runtimeAdapter === null) {
      this.runtimeAdapter =
        this.customRuntimeAdapter ?? (await createDefaultOrtRuntimeAdapter());
    }

    const webgpuSupported = await this.checkWebGpuSupport();

    // WebGPU + FP16 を優先試行し、失敗または非対応時は WASM + FP32 へ自動フォールバック
    if (webgpuSupported) {
      const fp16 = selectModelVariant(true, this.versions);
      const fp16Url = `${this.modelBaseUrl}/${fp16.filename}`;
      try {
        const bytes = await this.fetchModelBytesFn(fp16Url);
        this.session = await this.runtimeAdapter.createSession(bytes, 'webgpu');
        this.activeBackend = 'webgpu';
        this.activeVariant = 'fp16';
        return;
      } catch {
        // WebGPU/FP16 が使えない場合は WASM + FP32 へ安全にフォールバック
      }
    }

    const fp32 = selectModelVariant(false, this.versions);
    const fp32Url = `${this.modelBaseUrl}/${fp32.filename}`;
    let bytes: Uint8Array;
    try {
      bytes = await this.fetchModelBytesFn(fp32Url);
    } catch (err) {
      if (err instanceof DetectorError) {
        throw err;
      }
      throw createModelNotFoundError(fp32Url, err);
    }

    try {
      this.session = await this.runtimeAdapter.createSession(bytes, 'wasm');
      this.activeBackend = 'wasm';
      this.activeVariant = 'fp32';
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      throw createInferenceFailedError(detail, err);
    }
  }

  private ensureWorker(): Worker {
    if (this.worker === null) {
      const worker = new Worker(new URL('./onnxWorker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (event: MessageEvent<OnnxWorkerResponse>) => {
        const msg = event.data;
        const pending = this.pendingRequests.get(msg.id);
        if (pending === undefined) {
          return;
        }
        this.pendingRequests.delete(msg.id);

        if (msg.type === 'error') {
          if (msg.code === 'MODEL_NOT_FOUND') {
            pending.reject(createModelNotFoundError(msg.message));
          } else {
            pending.reject(createInferenceFailedError(msg.message));
          }
          return;
        }
        pending.resolve(msg);
      };
      worker.onerror = (err) => {
        const error = createInferenceFailedError(
          err.message || 'Web Worker でエラーが発生しました。',
        );
        for (const pending of this.pendingRequests.values()) {
          pending.reject(error);
        }
        this.pendingRequests.clear();
      };
      this.worker = worker;
    }
    return this.worker;
  }

  private sendWorkerRequest(
    request: OnnxWorkerRequest,
    transfer?: Transferable[],
  ): Promise<OnnxWorkerResponse> {
    const worker = this.ensureWorker();
    return new Promise<OnnxWorkerResponse>((resolve, reject) => {
      this.pendingRequests.set(request.id, { resolve, reject });
      if (transfer !== undefined && transfer.length > 0) {
        worker.postMessage(request, transfer);
      } else {
        worker.postMessage(request);
      }
    });
  }
}
