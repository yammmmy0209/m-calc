/** 牌のスート（種類） */
export type Suit = 'm' | 'p' | 's' | 'z';

/** 萬子（赤5萬 0m を含む） */
export type ManTile = '1m' | '2m' | '3m' | '4m' | '5m' | '6m' | '7m' | '8m' | '9m' | '0m';

/** 筒子（赤5筒 0p を含む） */
export type PinTile = '1p' | '2p' | '3p' | '4p' | '5p' | '6p' | '7p' | '8p' | '9p' | '0p';

/** 索子（赤5索 0s を含む） */
export type SouTile = '1s' | '2s' | '3s' | '4s' | '5s' | '6s' | '7s' | '8s' | '9s' | '0s';

/** 字牌（1z:東 2z:南 3z:西 4z:北 5z:白 6z:發 7z:中） */
export type HonorTile = '1z' | '2z' | '3z' | '4z' | '5z' | '6z' | '7z';

/** 赤ドラを含む全 37 種の牌コード */
export type TileCode = ManTile | PinTile | SouTile | HonorTile;

/** 赤ドラを通常5へ正規化した 34 種の基準牌コード */
export type BaseTileCode = Exclude<TileCode, '0m' | '0p' | '0s'>;

/** 風（東・南・西・北） */
export type Wind = 'east' | 'south' | 'west' | 'north';

/** 対局人数（四麻 / 三麻） */
export type PlayerCount = 4 | 3;

/** 副露・槓の種別 */
export type MeldType = 'chi' | 'pon' | 'minkan' | 'kakan' | 'ankan';

/** 副露ブロック */
export interface Meld {
  readonly type: MeldType;
  readonly tiles: readonly TileCode[];
}

/** 和了形計算の入力手牌データ */
export interface HandInput {
  /** 門前手牌（和了牌を除く。副露 1 組あたり 3 枚減る） */
  readonly closedTiles: readonly TileCode[];
  /** 副露（チー・ポン・明槓・加槓・暗槓） */
  readonly melds: readonly Meld[];
  /** 和了牌（最後にツモ・ロンした牌） */
  readonly winTile: TileCode;
  /** 表ドラ表示牌（めくられている牌、最大 5 枚） */
  readonly doraIndicators?: readonly TileCode[];
  /** 裏ドラ表示牌（リーチ時のみ反映、最大 5 枚） */
  readonly uraDoraIndicators?: readonly TileCode[];
  /** 三麻における抜きドラ（北）の枚数（0〜4） */
  readonly kitaCount?: number;
}

/** あがり方 */
export type WinType = 'tsumo' | 'ron';

/** リーチ状態 */
export type RiichiState = 'none' | 'riichi' | 'double_riichi';

/** 場況・和了状況の入力データ */
export interface RoundContext {
  /** 親（東家）かどうか */
  readonly isDealer: boolean;
  /** ツモ / ロン */
  readonly winType: WinType;
  /** 場風 */
  readonly roundWind: Wind;
  /** 自風（親は東、子は南/西/北） */
  readonly seatWind: Wind;
  /** リーチ状態 */
  readonly riichi?: RiichiState;
  /** 一発 */
  readonly ippatsu?: boolean;
  /** 嶺上開花 */
  readonly rinshan?: boolean;
  /** 槍槓 */
  readonly chankan?: boolean;
  /** 海底摸月 */
  readonly haitei?: boolean;
  /** 河底撈魚 */
  readonly houtei?: boolean;
  /** 天和 */
  readonly tenhou?: boolean;
  /** 地和 */
  readonly chiihou?: boolean;
  /** 本場数（0 以上） */
  readonly honba?: number;
  /** 場に出ているリーチ棒（供託）本数（0 以上） */
  readonly riichiSticks?: number;
}

/** ローカルルール設定 */
export interface RuleConfig {
  /** ゲーム形式（4: 四人打ち / 3: 三人打ち） */
  readonly playerCount: PlayerCount;
  /** 切り上げ満貫（30符4翻・60符3翻を満貫とする） */
  readonly kiriageMangan: boolean;
  /** 赤ドラを有効にする */
  readonly redDora: boolean;
  /** 食いタンを有効にする */
  readonly kuitan: boolean;
  /** 連風牌の雀頭の符（4符 or 2符） */
  readonly doubleWindPairFu: 4 | 2;
  /** 食い平和形ロンの符（30符切り上げ or 20符扱い） */
  readonly openPinfuRonFu: 30 | 20;
  /** 数え役満（13翻以上を役満とする） */
  readonly kazoeYakuman: boolean;
  /** ダブル役満（純正九蓮・四暗刻単騎・国士13面・大四喜） */
  readonly doubleYakuman: boolean;
  /** 役満の複合を許可する */
  readonly multipleYakuman: boolean;
  /** 三麻ツモ損（true: ツモ損あり / false: ツモ損なし折半） */
  readonly sanmaTsumoLoss: boolean;
  /** 1 本場あたりの点数（通常 300 点、三麻で 200 点切替も可） */
  readonly honbaPoints: 300 | 200;
}

/** SPEC v1.1 §4.2 準拠のデフォルトルール設定 */
export const DEFAULT_RULE_CONFIG: RuleConfig = {
  playerCount: 4,
  kiriageMangan: false,
  redDora: true,
  kuitan: true,
  doubleWindPairFu: 4,
  openPinfuRonFu: 30,
  kazoeYakuman: true,
  doubleYakuman: false,
  multipleYakuman: true,
  sanmaTsumoLoss: true,
  honbaPoints: 300,
};

/** よく使うルールプリセット */
export const RULE_PRESETS: Readonly<Record<'standard4p' | 'mLeague4p' | 'standard3p', RuleConfig>> = {
  standard4p: { ...DEFAULT_RULE_CONFIG },
  mLeague4p: {
    ...DEFAULT_RULE_CONFIG,
    kiriageMangan: true,
  },
  standard3p: {
    ...DEFAULT_RULE_CONFIG,
    playerCount: 3,
    sanmaTsumoLoss: true,
    honbaPoints: 200,
  },
};

/** 点数ランク */
export type ScoreRank =
  | 'normal'
  | 'mangan'
  | 'haneman'
  | 'baiman'
  | 'sanbaiman'
  | 'kazoe_yakuman'
  | 'yakuman'
  | 'double_yakuman'
  | 'triple_yakuman'
  | 'multiple_yakuman';

/** 和了形の種別 */
export type HandForm = 'standard' | 'chiitoitsu' | 'kokushi';

/** 待ち形の種別 */
export type WaitType =
  | 'ryanmen'
  | 'shanpon'
  | 'kanchan'
  | 'penchan'
  | 'tanki'
  | 'kokushi_single'
  | 'kokushi_13';

/** 成立役の詳細（初心者向け解説付き） */
export interface YakuDetail {
  readonly id: string;
  readonly name: string;
  readonly reading: string;
  readonly han: number;
  readonly description: string;
  readonly isYakuman: boolean;
  readonly yakumanMultiplier?: number;
}

/** 符計算の内訳項目（初心者向け解説付き） */
export interface FuDetail {
  readonly category:
    | 'base'
    | 'win_method'
    | 'wait'
    | 'pair'
    | 'mentsu'
    | 'rounding'
    | 'fixed'
    | 'yakuman';
  readonly label: string;
  readonly fu: number;
  readonly description: string;
}

/** ドラ表示牌から導出されたドラ 1 枚ごとの情報 */
export interface DoraDetailItem {
  readonly indicator: TileCode;
  readonly doraTile: BaseTileCode;
  readonly count: number;
}

/** ドラ集計結果 */
export interface DoraSummary {
  /** 表ドラ詳細（表示牌ごと） */
  readonly omote: readonly DoraDetailItem[];
  /** 裏ドラ詳細（リーチ時のみ反映） */
  readonly ura: readonly DoraDetailItem[];
  /** 表ドラ合計枚数 */
  readonly omoteCount: number;
  /** 裏ドラ合計枚数 */
  readonly uraCount: number;
  /** 赤ドラ合計枚数 */
  readonly redCount: number;
  /** 三麻抜きドラ（北）の枚数 */
  readonly kitaCount: number;
  /** ドラ翻数合計 */
  readonly totalDora: number;
}

/** 支払い・獲得点数内訳 */
export interface PaymentBreakdown {
  /** 和了の基本獲得点（本場・供託を除く） */
  readonly baseWinPoints: number;
  /** 本場ボーナス合計 */
  readonly honbaBonus: number;
  /** 供託リーチ棒ボーナス合計 */
  readonly riichiBonus: number;
  /** 合計獲得点（本場・供託込み） */
  readonly totalPoints: number;
  /** ロン時の放銃者支払い（本場込み） */
  readonly ronPay?: number;
  /** ツモ時の親支払い（本場込み） */
  readonly dealerPay?: number;
  /** ツモ時の子 1 人あたり支払い（本場込み） */
  readonly nonDealerPay?: number;
  /** ツモ時に支払う子人数 */
  readonly nonDealerPayerCount?: number;
  /** 初心者向けの申告フレーズ */
  readonly declarationText: string;
}

/** 点数計算結果 */
export interface ScoreResult {
  readonly isValid: true;
  readonly handForm: HandForm;
  readonly waitType: WaitType;
  readonly isMenzen: boolean;
  readonly han: number;
  readonly fu: number;
  readonly rawFu: number;
  readonly basePoints: number;
  readonly rank: ScoreRank;
  readonly rankLabel: string;
  readonly isYakuman: boolean;
  readonly isKazoeYakuman: boolean;
  readonly yakumanMultiplier: number;
  readonly yaku: readonly YakuDetail[];
  readonly dora: DoraSummary;
  readonly fuDetails: readonly FuDetail[];
  readonly payment: PaymentBreakdown;
}

/** バリデーションエラーコード */
export type ValidationErrorCode =
  | 'INVALID_TILE_CODE'
  | 'FORBIDDEN_SANMA_TILE'
  | 'INVALID_MELD'
  | 'INVALID_HAND_TILE_COUNT'
  | 'TILE_COUNT_EXCEEDED'
  | 'INVALID_CONTEXT'
  | 'NOT_WINNING_HAND'
  | 'NO_YAKU';

/** バリデーションエラー情報 */
export interface ValidationError {
  readonly code: ValidationErrorCode;
  readonly message: string;
  readonly tile?: TileCode;
}

/** calculateScore の戻り値 */
export type ScoreCalculationOutcome =
  | { readonly ok: true; readonly result: ScoreResult }
  | { readonly ok: false; readonly error: ValidationError };
