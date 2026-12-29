import type { TileDetector } from '@mahjong/vision-core';

/** モック検出器で切り替え可能な 4 シナリオ */
export type MockScenarioId =
  | 'normal_closed'
  | 'melds_ankan'
  | 'low_conf_uncertain'
  | 'missing_tiles';

/** モックシナリオの表示メタデータ */
export interface MockScenarioInfo {
  readonly id: MockScenarioId;
  readonly title: string;
  readonly badge: string;
  readonly description: string;
}

/** アダプター経由で取得した撮影・選択画像データ（長辺 1280px 以下へ正規化済み） */
export interface CapturedImage {
  readonly dataUrl: string;
  readonly width: number;
  readonly height: number;
  readonly aspectRatio: number;
  readonly source: 'camera' | 'album' | 'mock';
}

/** 検出器モード（環境変数 VITE_DETECTOR_MODE で切替） */
export type DetectorMode = 'mock' | 'onnx';

/** Web アプリ向け拡張検出器インターフェース */
export interface WebTileDetector extends TileDetector<CapturedImage> {
  readonly mode: DetectorMode;
  setMockScenario?(scenario: MockScenarioId): void;
  getMockScenario?(): MockScenarioId;
}
