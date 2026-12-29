import type { MeldType, TileCode } from '@mahjong/mahjong-core';
import type { ModelLabel } from '@mahjong/model-assets';

/**
 * 0.0〜1.0 の正規化座標系で表されるバウンディングボックス
 * x, y は左上頂点、width, height は幅と高さ
 */
export interface NormalizedBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** 将来の OBB（回転 BBox）対応用の回転角（度・任意） */
  readonly angleDeg?: number;
}

/** 推論時の牌ラベル候補と信頼度 */
export interface TileCandidate {
  readonly label: ModelLabel;
  readonly confidence: number;
}

/** 1 枚の牌検出結果（推論アダプターと vision-core の共通境界型） */
export interface TileDetection {
  readonly id: string;
  readonly label: ModelLabel;
  readonly confidence: number;
  readonly box: NormalizedBox;
  /** 低信頼度時などに保持する上位候補（最大 3 件、信頼度降順） */
  readonly candidates?: readonly TileCandidate[];
}

/** 検出器 1 回の実行結果 */
export interface DetectionResult {
  readonly detections: readonly TileDetection[];
  /** 元画像のアスペクト比（width / height） */
  readonly imageAspectRatio: number;
  readonly inferenceTimeMs?: number;
  readonly backend?: 'mock' | 'webgpu' | 'wasm' | 'native';
}

/**
 * プラットフォーム非依存の牌検出器インターフェース
 * Web（ONNX Runtime Web / Mock）や将来の Expo ネイティブ実装で共通利用する
 */
export interface TileDetector<TImageInput> {
  readonly name: string;
  initialize?(): Promise<void>;
  detect(image: TImageInput): Promise<DetectionResult>;
  dispose?(): Promise<void> | void;
}

/** レイアウト解析で検出される 4 種類の警告コード（SPEC v1.1 §3.2 準拠） */
export type LayoutWarningCode =
  | 'LOW_CONFIDENCE_TILES'
  | 'TILE_COUNT_MISMATCH'
  | 'WIN_TILE_UNCERTAIN'
  | 'AMBIGUOUS_MELD';

/** 初心者向けメッセージ付きの警告情報 */
export interface LayoutWarning {
  readonly code: LayoutWarningCode;
  readonly message: string;
  readonly affectedIds?: readonly string[];
}

/** レイアウト解析後の個別牌データ */
export interface AnalyzedTile {
  readonly id: string;
  /** mahjong-core で扱う 37 種の牌コード（背面牌 back は推定補完される） */
  readonly tile: TileCode;
  /** 検出器が出力した元ラベル（back を含む 38 クラス） */
  readonly rawLabel: ModelLabel;
  readonly confidence: number;
  readonly box: NormalizedBox;
  /** 上位候補（UI の候補ピッカー表示用） */
  readonly candidates: readonly TileCandidate[];
  readonly isLowConfidence: boolean;
  readonly isRotated: boolean;
}

/** レイアウト解析後の副露ブロック */
export interface AnalyzedMeld {
  readonly id: string;
  readonly type: MeldType;
  readonly tiles: readonly AnalyzedTile[];
  /** 副露の種類・構成が曖昧な場合 true（UI で 4 択確認を表示） */
  readonly ambiguous: boolean;
}

/** 手牌レイアウト解析の結果 */
export interface HandLayoutResult {
  /** 門前手牌（和了牌を除く、左→右ソート済み） */
  readonly closedTiles: readonly AnalyzedTile[];
  /** 分離された和了牌（不明時は暫定で右端を採用しつつ警告フラグを付与） */
  readonly winTile: AnalyzedTile | null;
  /** 抽出された副露ブロック（チー・ポン・明槓・加槓・暗槓） */
  readonly melds: readonly AnalyzedMeld[];
  /** 初心者向けリカバリー UI 用の警告一覧 */
  readonly warnings: readonly LayoutWarning[];
  /** 主軸から大きく外れて除外された検出（捨て牌ノイズ等） */
  readonly outlierDetections: readonly TileDetection[];
  /** 門前＋和了牌の検出枚数 */
  readonly closedAndWinCount: number;
  /** 副露数から期待される門前＋和了牌の枚数（14 - melds * 3） */
  readonly expectedClosedAndWinCount: number;
}

/** 手牌レイアウト解析器インターフェース */
export interface HandLayoutAnalyzer {
  analyze(
    detections: readonly TileDetection[],
    imageAspectRatio: number,
  ): HandLayoutResult;
}
