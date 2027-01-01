import { calculateScore, DEFAULT_RULE_CONFIG } from '@mahjong/mahjong-core';
import {
  getClassIdByLabel,
  MODEL_VERSIONS,
  NUM_CLASSES,
  type ModelLabel,
} from '@mahjong/model-assets';
import {
  computeLetterboxTransform,
  DefaultHandLayoutAnalyzer,
} from '@mahjong/vision-core';
import { describe, expect, it, vi } from 'vitest';
import { createTileDetector, resolveDetectorMode } from '../adapters/detectorFactory.js';
import { DetectorError, type CapturedImage } from '../adapters/detectorTypes.js';
import { letterboxRgbaBuffer } from '../adapters/onnxPreprocess.js';
import {
  fetchModelBytesWithValidation,
  OnnxWebTileDetector,
  selectModelVariant,
  type DisposableTensor,
  type OnnxRuntimeAdapter,
  type OnnxSessionLike,
} from '../adapters/onnxWebDetector.js';
import {
  createEditableHandFromLayout,
  toHandInput,
  toRoundContext,
} from '../types/handEditor.js';

/** テスト用の単色ダミー画像（RGBA バッファ付き）を生成 */
function createDummyCapturedImage(
  width = 320,
  height = 180,
  rgba: readonly [number, number, number, number] = [20, 120, 60, 255],
): CapturedImage {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    buf[i * 4] = rgba[0];
    buf[i * 4 + 1] = rgba[1];
    buf[i * 4 + 2] = rgba[2];
    buf[i * 4 + 3] = rgba[3];
  }
  return {
    dataUrl: 'data:image/png;base64,',
    width,
    height,
    aspectRatio: width / height,
    source: 'camera',
    rgbaData: buf,
  };
}

/** テスト用：指定ラベル配列を YOLO11 生テンソル [1, 4 + 38, numAnchors] へ埋め込む */
function buildSyntheticYoloOutput(
  tiles: readonly {
    readonly label: ModelLabel;
    readonly normX: number;
    readonly normY: number;
    readonly normW: number;
    readonly normH: number;
    readonly score: number;
  }[],
  origW: number,
  origH: number,
  numAnchors = 64,
): Float32Array {
  const { inputWidth, inputHeight } = MODEL_VERSIONS.preprocess;
  const transform = computeLetterboxTransform(origW, origH, inputWidth, inputHeight);
  const rows = 4 + NUM_CLASSES;
  const tensor = new Float32Array(rows * numAnchors);

  tiles.forEach((tile, idx) => {
    const classId = getClassIdByLabel(tile.label);
    const cx =
      (tile.normX + tile.normW / 2) * origW * transform.scale + transform.padX;
    const cy =
      (tile.normY + tile.normH / 2) * origH * transform.scale + transform.padY;
    const w = tile.normW * origW * transform.scale;
    const h = tile.normH * origH * transform.scale;

    tensor[0 * numAnchors + idx] = cx;
    tensor[1 * numAnchors + idx] = cy;
    tensor[2 * numAnchors + idx] = w;
    tensor[3 * numAnchors + idx] = h;
    tensor[(4 + classId) * numAnchors + idx] = tile.score;
  });

  return tensor;
}

describe('OnnxWebTileDetector 前処理・モックセッション・vision-core 結合テスト', () => {
  it('versions.json の入力サイズと余白色（[114, 114, 114]）で正しくレターボックス前処理される', () => {
    const { inputWidth, inputHeight, letterboxPaddingColor } =
      MODEL_VERSIONS.preprocess;
    const dummy = createDummyCapturedImage(320, 160, [255, 0, 128, 255]);
    const preprocessed = letterboxRgbaBuffer(
      dummy.rgbaData!,
      dummy.width,
      dummy.height,
      MODEL_VERSIONS.preprocess,
    );

    expect(preprocessed.dims).toEqual([1, 3, inputHeight, inputWidth]);
    expect(preprocessed.tensorData.length).toBe(3 * inputWidth * inputHeight);

    const planeSize = inputWidth * inputHeight;
    // 上端余白 (y=0, x=0) は versions.json の letterboxPaddingColor / 255 になっていること
    expect(preprocessed.tensorData[0]).toBeCloseTo(
      letterboxPaddingColor[0] / 255,
      4,
    );
    expect(preprocessed.tensorData[planeSize]).toBeCloseTo(
      letterboxPaddingColor[1] / 255,
      4,
    );
    expect(preprocessed.tensorData[2 * planeSize]).toBeCloseTo(
      letterboxPaddingColor[2] / 255,
      4,
    );

    // 画像中央付近 (y=inputHeight/2, x=inputWidth/2) は元画像色 [255, 0, 128] / 255 が反映されていること
    const centerIdx = Math.floor(inputHeight / 2) * inputWidth + Math.floor(inputWidth / 2);
    expect(preprocessed.tensorData[centerIdx]).toBeCloseTo(1.0, 4);
    expect(preprocessed.tensorData[planeSize + centerIdx]).toBeCloseTo(0.0, 4);
    expect(preprocessed.tensorData[2 * planeSize + centerIdx]).toBeCloseTo(
      128 / 255,
      4,
    );
  });

  it('前処理 → モック ONNX セッション → vision-core 後処理 → mahjong-core 点数計算が一気通貫で動作し、Tensor が finally 解放される', async () => {
    const dummy = createDummyCapturedImage(640, 360);
    // 1m2m3m 1p2p3p 1s2s3s 5p6p 8s8s + 7p（和了牌）
    const labels: ModelLabel[] = [
      '1m', '2m', '3m', '1p', '2p', '3p', '1s', '2s', '3s', '5p', '6p', '8s', '8s', '7p',
    ];
    const syntheticSpecs = labels.map((label, i) => ({
      label,
      normX: 0.05 + i * 0.055 + (i === 13 ? 0.045 : 0),
      normY: 0.42,
      normW: 0.045,
      normH: 0.14,
      score: 0.92,
    }));
    const rawYolo = buildSyntheticYoloOutput(syntheticSpecs, dummy.width, dummy.height);

    const inputDispose = vi.fn();
    const outputDispose = vi.fn();
    let capturedFeedKey = '';
    let capturedProvider: string | null = null;
    let capturedUrl = '';

    const mockSession: OnnxSessionLike = {
      inputNames: [MODEL_VERSIONS.preprocess.inputTensorName],
      outputNames: [MODEL_VERSIONS.preprocess.outputTensorName],
      async run(feeds) {
        capturedFeedKey = Object.keys(feeds)[0] ?? '';
        const outTensor: DisposableTensor = {
          type: 'float32',
          dims: [1, 4 + NUM_CLASSES, 64],
          data: rawYolo,
          dispose: outputDispose,
        };
        return {
          [MODEL_VERSIONS.preprocess.outputTensorName]: outTensor,
        };
      },
      release: vi.fn(),
    };

    const runtimeAdapter: OnnxRuntimeAdapter = {
      async createSession(_bytes, provider) {
        capturedProvider = provider;
        return mockSession;
      },
      createTensor(type, data, dims) {
        return { type, data, dims, dispose: inputDispose };
      },
    };

    const detector = new OnnxWebTileDetector({
      modelBaseUrl: '/models',
      useWorker: false,
      checkWebGpuSupport: async () => true,
      fetchModelBytes: async (url) => {
        capturedUrl = url;
        return new Uint8Array(128);
      },
      runtimeAdapter,
    });

    const detection = await detector.detect(dummy);

    // WebGPU + FP16 優先、versions.json のテンソル名を動的参照
    expect(capturedProvider).toBe('webgpu');
    expect(capturedUrl).toBe(`/models/${MODEL_VERSIONS.variants.fp16.filename}`);
    expect(capturedFeedKey).toBe(MODEL_VERSIONS.preprocess.inputTensorName);
    expect(detection.backend).toBe('webgpu');
    expect(detection.detections).toHaveLength(14);

    // finally で入出力 ort.Tensor が確実に dispose() されていること
    expect(inputDispose).toHaveBeenCalledTimes(1);
    expect(outputDispose).toHaveBeenCalledTimes(1);

    // vision-core の HandLayoutAnalyzer と mahjong-core の点数計算へ接続
    const analyzer = new DefaultHandLayoutAnalyzer();
    const layout = analyzer.analyze(
      detection.detections,
      detection.imageAspectRatio,
    );
    expect(layout.closedTiles).toHaveLength(13);
    expect(layout.winTile?.tile).toBe('7p');
    expect(layout.warnings).toHaveLength(0);

    const editable = {
      ...createEditableHandFromLayout(layout),
      doraIndicators: ['9m' as const],
    };
    const handInput = toHandInput(editable);
    const context = toRoundContext({
      isDealer: false,
      winType: 'ron',
      riichi: 'none',
      ippatsu: false,
      roundWind: 'east',
      seatWind: 'south',
      honba: 0,
      riichiSticks: 0,
      rinshan: false,
      chankan: false,
      haitei: false,
      houtei: false,
      tenhou: false,
      chiihou: false,
    });

    const outcome = calculateScore(handInput!, context!, DEFAULT_RULE_CONFIG);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.result.han).toBe(4);
      expect(outcome.result.fu).toBe(30);
      expect(outcome.result.payment.ronPay).toBe(7700);
    }

    await detector.dispose();
  });

  it('WebGPU 非対応時および WebGPU 初期化失敗時は WASM + FP32 へ自動フォールバックする', async () => {
    const requestedUrls: string[] = [];
    const requestedProviders: string[] = [];

    const mockSession: OnnxSessionLike = {
      inputNames: [MODEL_VERSIONS.preprocess.inputTensorName],
      outputNames: [MODEL_VERSIONS.preprocess.outputTensorName],
      async run() {
        return {
          [MODEL_VERSIONS.preprocess.outputTensorName]: {
            type: 'float32',
            dims: [1, 4 + NUM_CLASSES, 4],
            data: new Float32Array((4 + NUM_CLASSES) * 4),
            dispose: vi.fn(),
          },
        };
      },
    };

    const runtimeAdapter: OnnxRuntimeAdapter = {
      async createSession(_bytes, provider) {
        requestedProviders.push(provider);
        if (provider === 'webgpu') {
          throw new Error('WebGPU shader compile failed');
        }
        return mockSession;
      },
      createTensor(type, data, dims) {
        return { type, data, dims, dispose: vi.fn() };
      },
    };

    const detector = new OnnxWebTileDetector({
      modelBaseUrl: '/models',
      useWorker: false,
      checkWebGpuSupport: async () => true,
      fetchModelBytes: async (url) => {
        requestedUrls.push(url);
        return new Uint8Array(128);
      },
      runtimeAdapter,
    });

    const result = await detector.detect(createDummyCapturedImage());
    expect(requestedProviders).toEqual(['webgpu', 'wasm']);
    expect(requestedUrls).toEqual([
      `/models/${MODEL_VERSIONS.variants.fp16.filename}`,
      `/models/${MODEL_VERSIONS.variants.fp32.filename}`,
    ]);
    expect(detector.getActiveBackend()).toBe('wasm');
    expect(detector.getActiveVariant()).toBe('fp32');
    // 0 枚検出時はクラッシュせず空配列を返す
    expect(result.detections).toEqual([]);

    expect(selectModelVariant(false).variantKey).toBe('fp32');
    expect(selectModelVariant(true).variantKey).toBe('fp16');
  });

  it('モデル未配置（404 / HTML フォールバック）や推論例外でも安全に DetectorError を返し Tensor を解放する', async () => {
    const fp32Url = `/models/${MODEL_VERSIONS.variants.fp32.filename}`;

    // 404 応答
    await expect(
      fetchModelBytesWithValidation(
        fp32Url,
        MODEL_VERSIONS.modelVersion,
        async () => new Response('Not Found', { status: 404 }),
      ),
    ).rejects.toMatchObject({
      code: 'MODEL_NOT_FOUND',
    });

    // SPA HTML フォールバック応答（200 OK だが text/html）
    await expect(
      fetchModelBytesWithValidation(
        fp32Url,
        MODEL_VERSIONS.modelVersion,
        async () =>
          new Response('<!doctype html><html></html>', {
            status: 200,
            headers: { 'content-type': 'text/html; charset=utf-8' },
          }),
      ),
    ).rejects.toMatchObject({
      code: 'MODEL_NOT_FOUND',
    });

    // 推論失敗時でも inputTensor.dispose() が finally で呼ばれること
    const inputDispose = vi.fn();
    const failingDetector = new OnnxWebTileDetector({
      useWorker: false,
      checkWebGpuSupport: async () => false,
      fetchModelBytes: async () => new Uint8Array(128),
      runtimeAdapter: {
        async createSession() {
          return {
            inputNames: [MODEL_VERSIONS.preprocess.inputTensorName],
            outputNames: [MODEL_VERSIONS.preprocess.outputTensorName],
            async run() {
              throw new Error('WASM OOM');
            },
          };
        },
        createTensor(type, data, dims) {
          return { type, data, dims, dispose: inputDispose };
        },
      },
    });

    await expect(
      failingDetector.detect(createDummyCapturedImage()),
    ).rejects.toBeInstanceOf(DetectorError);
    expect(inputDispose).toHaveBeenCalledTimes(1);

    // detectorFactory 切替確認
    expect(resolveDetectorMode('mock')).toBe('mock');
    expect(resolveDetectorMode('onnx')).toBe('onnx');
    expect(createTileDetector('normal_closed', 'mock').mode).toBe('mock');
    expect(createTileDetector('normal_closed', 'onnx').mode).toBe('onnx');
  });

  it('Worker 実行時に postprocessOptions を転送し、float16 再試行中の例外でも二重 dispose しない', async () => {
    const prevWorker = globalThis.Worker;
    let postedRequest: Record<string, unknown> | null = null;
    let transferredCount = 0;

    class FakeWorker {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: ErrorEvent) => void) | null = null;
      postMessage(msg: Record<string, unknown>, transfer?: Transferable[]) {
        postedRequest = msg;
        transferredCount = transfer?.length ?? 0;
        const id = msg['id'] as number;
        if (msg['type'] === 'dispose') {
          this.onmessage?.({ data: { type: 'dispose_ok', id } } as MessageEvent);
          return;
        }
        this.onmessage?.({
          data: {
            type: 'infer_ok',
            id,
            detections: [],
            backend: 'webgpu',
            inferenceTimeMs: 12,
          },
        } as MessageEvent);
      }
      terminate() {}
    }

    Object.defineProperty(globalThis, 'Worker', {
      configurable: true,
      value: FakeWorker,
    });

    try {
      const workerDetector = new OnnxWebTileDetector({
        useWorker: true,
        postprocessOptions: {
          confidenceThreshold: 0.42,
          crossClassIouThreshold: 0.68,
        },
      });
      const res = await workerDetector.detect(createDummyCapturedImage(160, 90));
      expect(res.backend).toBe('webgpu');
      expect(transferredCount).toBe(1);
      expect(postedRequest?.['postprocessOptions']).toEqual({
        confidenceThreshold: 0.42,
        crossClassIouThreshold: 0.68,
      });
      await workerDetector.dispose();
    } finally {
      Object.defineProperty(globalThis, 'Worker', {
        configurable: true,
        value: prevWorker,
      });
    }

    // float16 フォールバック時に createTensor('float16', ...) が例外を投げても float32 Tensor が二重 dispose されないこと
    const f32Dispose = vi.fn();
    const retryDetector = new OnnxWebTileDetector({
      useWorker: false,
      checkWebGpuSupport: async () => false,
      fetchModelBytes: async () => new Uint8Array(128),
      runtimeAdapter: {
        async createSession() {
          return {
            inputNames: ['images'],
            outputNames: ['output0'],
            async run() {
              throw new Error('Expected float16 tensor input');
            },
          };
        },
        createTensor(type, data, dims) {
          if (type === 'float16') {
            throw new Error('float16 allocation failed');
          }
          return { type, data, dims, dispose: f32Dispose };
        },
      },
    });

    await expect(
      retryDetector.detect(createDummyCapturedImage(64, 64)),
    ).rejects.toBeInstanceOf(DetectorError);
    expect(f32Dispose).toHaveBeenCalledTimes(1);
  });
});
