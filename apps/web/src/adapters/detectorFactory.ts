import type { DetectorMode, MockScenarioId, WebTileDetector } from './detectorTypes.js';
import { MockTileDetector } from './mockTileDetector.js';

/**
 * 環境変数 VITE_DETECTOR_MODE を読み取り検出器モードを返す（M2 は mock が既定）
 */
export function resolveDetectorMode(): DetectorMode {
  const raw = import.meta.env.VITE_DETECTOR_MODE;
  if (raw === 'onnx') {
    return 'onnx';
  }
  return 'mock';
}

/**
 * プラットフォーム・モードに応じた TileDetector インスタンスを生成する
 * （M3 で ONNX Runtime Web 実装を追加する際はここへ分岐を追加する）
 */
export function createTileDetector(
  initialScenario: MockScenarioId = 'normal_closed',
): WebTileDetector {
  const mode = resolveDetectorMode();
  if (mode === 'onnx') {
    // M3 で OnnxWebTileDetector へ差し替え予定（未実装時は安全に Mock へフォールバック）
    return new MockTileDetector(initialScenario);
  }
  return new MockTileDetector(initialScenario);
}
