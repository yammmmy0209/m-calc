import type { DetectorMode, MockScenarioId, WebTileDetector } from './detectorTypes.js';
import { MockTileDetector } from './mockTileDetector.js';
import { OnnxWebTileDetector } from './onnxWebDetector.js';

/**
 * 環境変数 VITE_DETECTOR_MODE を読み取り検出器モードを返す（既定: mock、モデル配置時は onnx）
 */
export function resolveDetectorMode(
  override?: string | undefined,
): DetectorMode {
  const raw = override ?? import.meta.env.VITE_DETECTOR_MODE;
  if (raw === 'onnx') {
    return 'onnx';
  }
  return 'mock';
}

/**
 * プラットフォーム・モードに応じた TileDetector インスタンスを生成する
 * - mock（既定）: 開発・デモ・モデル未配置時でも安定動作する MockTileDetector
 * - onnx: ブラウザ内 ONNX Runtime Web 推論（WebGPU/FP16 → WASM/FP32 自動フォールバック）
 */
export function createTileDetector(
  initialScenario: MockScenarioId = 'normal_closed',
  modeOverride?: DetectorMode,
): WebTileDetector {
  const mode = modeOverride ?? resolveDetectorMode();
  if (mode === 'onnx') {
    return new OnnxWebTileDetector();
  }
  return new MockTileDetector(initialScenario);
}
