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
  /** テストや直接バッファ入力用の任意 RGBA バッファ（未指定時は dataUrl からデコード） */
  readonly rgbaData?: Uint8ClampedArray;
}

/** 検出器モード（環境変数 VITE_DETECTOR_MODE で切替） */
export type DetectorMode = 'mock' | 'onnx';

/** ONNX 推論・検出時のエラー種別（初心者向けリカバリー UI 用） */
export type DetectorErrorCode =
  | 'MODEL_NOT_FOUND'
  | 'INFERENCE_FAILED'
  | 'NO_TILES_DETECTED';

/** 初心者向けメッセージ付きの検出エラー */
export class DetectorError extends Error {
  readonly code: DetectorErrorCode;
  readonly userTitle: string;
  readonly userHint: string;

  constructor(
    code: DetectorErrorCode,
    userTitle: string,
    message: string,
    userHint: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'DetectorError';
    this.code = code;
    this.userTitle = userTitle;
    this.userHint = userHint;
  }
}

/** 認識エラー・0 枚検出時に撮影画面へ表示するフィードバック */
export interface DetectionFeedback {
  readonly code: DetectorErrorCode;
  readonly title: string;
  readonly message: string;
  readonly hint: string;
}

/** Web アプリ向け拡張検出器インターフェース */
export interface WebTileDetector extends TileDetector<CapturedImage> {
  readonly mode: DetectorMode;
  setMockScenario?(scenario: MockScenarioId): void;
  getMockScenario?(): MockScenarioId;
}
