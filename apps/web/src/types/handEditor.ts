import {
  isRedTile,
  isSanmaForbiddenTile,
  isValidTileCode,
  normalizeTile,
  tileToIndex,
  type BaseTileCode,
  type HandInput,
  type Meld,
  type MeldType,
  type PlayerCount,
  type RiichiState,
  type RoundContext,
  type TileCode,
  type Wind,
  type WinType,
} from '@mahjong/mahjong-core';
import type { ModelLabel } from '@mahjong/model-assets';
import type {
  AnalyzedMeld,
  AnalyzedTile,
  HandLayoutResult,
  LayoutWarning,
  TileCandidate,
} from '@mahjong/vision-core';

/** Step 2 で編集可能な牌データ */
export interface EditableTile {
  readonly id: string;
  readonly tile: TileCode;
  readonly rawLabel: ModelLabel;
  readonly confidence: number;
  readonly candidates: readonly TileCandidate[];
  readonly isLowConfidence: boolean;
  readonly isRotated: boolean;
}

/** Step 2 で編集可能な副露ブロック */
export interface EditableMeld {
  readonly id: string;
  readonly type: MeldType;
  readonly tiles: readonly EditableTile[];
  readonly ambiguous: boolean;
}

/** Step 2〜3 で保持する手牌・ドラ状態 */
export interface EditableHandState {
  readonly closedTiles: readonly EditableTile[];
  readonly winTile: EditableTile | null;
  readonly melds: readonly EditableMeld[];
  readonly winTileUncertain: boolean;
  readonly doraIndicators: readonly TileCode[];
  readonly uraDoraIndicators: readonly TileCode[];
  readonly kitaCount: number;
}

/** Step 3 の明示選択用ドラフト場況（未選択項目は null） */
export interface DraftRoundContext {
  readonly isDealer: boolean | null;
  readonly winType: WinType | null;
  readonly riichi: RiichiState | null;
  readonly ippatsu: boolean;
  readonly roundWind: Wind | null;
  readonly seatWind: Wind | null;
  readonly honba: number;
  readonly riichiSticks: number;
  readonly rinshan: boolean;
  readonly chankan: boolean;
  readonly haitei: boolean;
  readonly houtei: boolean;
  readonly tenhou: boolean;
  readonly chiihou: boolean;
}

let nextEditableId = 1;

export function createEditableTile(
  tile: TileCode,
  overrides: Partial<EditableTile> = {},
): EditableTile {
  const id = overrides.id ?? `ed-${nextEditableId++}`;
  return {
    id,
    tile,
    rawLabel: overrides.rawLabel ?? tile,
    confidence: overrides.confidence ?? 1,
    candidates: overrides.candidates ?? [{ label: tile, confidence: 1 }],
    isLowConfidence: overrides.isLowConfidence ?? false,
    isRotated: overrides.isRotated ?? false,
  };
}

function fromAnalyzedTile(t: AnalyzedTile): EditableTile {
  return {
    id: t.id,
    tile: t.tile,
    rawLabel: t.rawLabel,
    confidence: t.confidence,
    candidates: t.candidates,
    isLowConfidence: t.isLowConfidence,
    isRotated: t.isRotated,
  };
}

function fromAnalyzedMeld(m: AnalyzedMeld): EditableMeld {
  return {
    id: m.id,
    type: m.type,
    tiles: m.tiles.map(fromAnalyzedTile),
    ambiguous: m.ambiguous,
  };
}

/** HandLayoutResult を Step 2 用の編集可能状態へ変換する */
export function createEditableHandFromLayout(
  layout: HandLayoutResult,
): EditableHandState {
  return {
    closedTiles: layout.closedTiles.map(fromAnalyzedTile),
    winTile: layout.winTile !== null ? fromAnalyzedTile(layout.winTile) : null,
    melds: layout.melds.map(fromAnalyzedMeld),
    winTileUncertain: layout.warnings.some((w) => w.code === 'WIN_TILE_UNCERTAIN'),
    doraIndicators: [],
    uraDoraIndicators: [],
    kitaCount: 0,
  };
}

/** 空の手動入力用状態を生成する */
export function createEmptyEditableHand(): EditableHandState {
  return {
    closedTiles: [],
    winTile: null,
    melds: [],
    winTileUncertain: false,
    doraIndicators: [],
    uraDoraIndicators: [],
    kitaCount: 0,
  };
}

/** すべて未選択の初期場況ドラフトを生成する */
export function createInitialDraftRoundContext(): DraftRoundContext {
  return {
    isDealer: null,
    winType: null,
    riichi: null,
    ippatsu: false,
    roundWind: null,
    seatWind: null,
    honba: 0,
    riichiSticks: 0,
    rinshan: false,
    chankan: false,
    haitei: false,
    houtei: false,
    tenhou: false,
    chiihou: false,
  };
}

/** 現在の編集状態から 4 種の警告一覧をリアルタイム算出する */
export function deriveCurrentWarnings(hand: EditableHandState): LayoutWarning[] {
  const warnings: LayoutWarning[] = [];

  const allTiles: EditableTile[] = [
    ...hand.closedTiles,
    ...(hand.winTile !== null ? [hand.winTile] : []),
    ...hand.melds.flatMap((m) => m.tiles),
  ];

  const lowConfIds = allTiles.filter((t) => t.isLowConfidence).map((t) => t.id);
  if (lowConfIds.length > 0) {
    warnings.push({
      code: 'LOW_CONFIDENCE_TILES',
      message: '赤い枠の牌は自信がありません。合っているか確認してください',
      affectedIds: lowConfIds,
    });
  }

  const closedAndWin = hand.closedTiles.length + (hand.winTile !== null ? 1 : 0);
  const expected = Math.max(0, 14 - hand.melds.length * 3);
  const effectiveTotal = closedAndWin + hand.melds.length * 3;
  if (closedAndWin !== expected || effectiveTotal !== 14) {
    const diff = expected - closedAndWin;
    warnings.push({
      code: 'TILE_COUNT_MISMATCH',
      message:
        diff > 0
          ? `牌が ${effectiveTotal} 枚しか見つかりませんでした（あと ${diff} 枚追加してください）`
          : `牌が ${effectiveTotal} 枚見つかりました（不要な牌を ${Math.abs(diff)} 枚削除してください）`,
    });
  }

  if (hand.winTileUncertain || hand.winTile === null) {
    warnings.push({
      code: 'WIN_TILE_UNCERTAIN',
      message: '最後にあがった牌（ツモ・ロンした牌）をタップして選んでください',
      ...(hand.winTile !== null ? { affectedIds: [hand.winTile.id] } : {}),
    });
  }

  const ambiguousMeldIds = hand.melds.filter((m) => m.ambiguous).map((m) => m.id);
  if (ambiguousMeldIds.length > 0) {
    warnings.push({
      code: 'AMBIGUOUS_MELD',
      message: '鳴いた牌（ポン・チー・カン）の組み合わせを確認してください',
      affectedIds: ambiguousMeldIds,
    });
  }

  return warnings;
}

/** 必須場況の未選択ラベル一覧を返す（空配列なら計算可能） */
export function getMissingRoundContextLabels(draft: DraftRoundContext): string[] {
  const missing: string[] = [];
  if (draft.isDealer === null) {
    missing.push('あなたは？（親 / 子）');
  }
  if (draft.winType === null) {
    missing.push('あがり方（ツモ / ロン）');
  }
  if (draft.riichi === null) {
    missing.push('リーチの有無');
  }
  if (draft.roundWind === null) {
    missing.push('場風');
  }
  if (draft.seatWind === null) {
    missing.push('自分の風');
  }
  return missing;
}

/** 確定済みの DraftRoundContext を mahjong-core の RoundContext へ変換する */
export function toRoundContext(draft: DraftRoundContext): RoundContext | null {
  if (
    draft.isDealer === null ||
    draft.winType === null ||
    draft.riichi === null ||
    draft.roundWind === null ||
    draft.seatWind === null
  ) {
    return null;
  }

  return {
    isDealer: draft.isDealer,
    winType: draft.winType,
    roundWind: draft.roundWind,
    seatWind: draft.seatWind,
    riichi: draft.riichi,
    ippatsu: draft.riichi !== 'none' && draft.ippatsu,
    rinshan: draft.winType === 'tsumo' && draft.rinshan,
    chankan: draft.winType === 'ron' && draft.chankan,
    haitei: draft.winType === 'tsumo' && draft.haitei,
    houtei: draft.winType === 'ron' && draft.houtei,
    tenhou: draft.isDealer && draft.winType === 'tsumo' && draft.tenhou,
    chiihou: !draft.isDealer && draft.winType === 'tsumo' && draft.chiihou,
    honba: draft.honba,
    riichiSticks: draft.riichiSticks,
  };
}

/** EditableHandState を mahjong-core の HandInput へ変換する */
export function toHandInput(
  hand: EditableHandState,
  playerCount?: PlayerCount,
): HandInput | null {
  if (hand.winTile === null) {
    return null;
  }

  const melds: Meld[] = hand.melds.map((m) => ({
    type: m.type,
    tiles: m.tiles.map((t) => t.tile),
  }));

  return {
    closedTiles: hand.closedTiles.map((t) => t.tile),
    melds,
    winTile: hand.winTile.tile,
    doraIndicators: hand.doraIndicators,
    uraDoraIndicators: hand.uraDoraIndicators,
    kitaCount:
      playerCount !== undefined && playerCount !== 3 ? 0 : hand.kitaCount,
  };
}

/** 門前＋和了＋副露に含まれる全牌コード配列を返す（ドラ枚数リアルタイム表示用） */
export function collectEditableTileCodes(hand: EditableHandState): TileCode[] {
  const result: TileCode[] = [];
  for (const t of hand.closedTiles) {
    if (isValidTileCode(t.tile)) {
      result.push(t.tile);
    }
  }
  if (hand.winTile !== null && isValidTileCode(hand.winTile.tile)) {
    result.push(hand.winTile.tile);
  }
  for (const m of hand.melds) {
    for (const t of m.tiles) {
      if (isValidTileCode(t.tile)) {
        result.push(t.tile);
      }
    }
  }
  return result;
}

/** 副露を考慮した門前＋あがり牌の目標枚数（通常 14 枚、鳴き 1 組ごとに -3 枚） */
export function getExpectedClosedAndWinCount(hand: EditableHandState): number {
  return Math.max(0, 14 - hand.melds.length * 3);
}

/** 現在の門前＋あがり牌の合計枚数 */
export function getClosedAndWinCount(hand: EditableHandState): number {
  return hand.closedTiles.length + (hand.winTile !== null ? 1 : 0);
}

/** 手牌・あがり牌・副露に含まれる各基準牌（赤ドラは通常 5 に統合）の使用枚数マップを返す */
export function countBaseTileUsage(
  hand: EditableHandState,
): Map<BaseTileCode, number> {
  const counts = new Map<BaseTileCode, number>();
  for (const tile of collectEditableTileCodes(hand)) {
    const base = normalizeTile(tile);
    counts.set(base, (counts.get(base) ?? 0) + 1);
  }
  return counts;
}

/** 手牌・あがり牌・副露に含まれる各牌コード（赤ドラ区別あり）の使用枚数マップを返す */
export function countExactTileUsage(
  hand: EditableHandState,
): Map<TileCode, number> {
  const counts = new Map<TileCode, number>();
  for (const tile of collectEditableTileCodes(hand)) {
    counts.set(tile, (counts.get(tile) ?? 0) + 1);
  }
  return counts;
}

export interface AppendTileResult {
  readonly hand: EditableHandState;
  readonly addedTo: 'closed' | 'win' | null;
}

/**
 * 連続入力で 1 枚を手牌へ追加する純粋関数
 * - 目標枚数（門前＋あがり牌）に達している場合、または同種 4 枚上限に達している場合は変更しない
 * - あがり牌が未設定で残り 1 枚目のときはあがり牌スロットに配置する
 */
export function appendTileToHand(
  hand: EditableHandState,
  tile: TileCode,
): AppendTileResult {
  const expected = getExpectedClosedAndWinCount(hand);
  const current = getClosedAndWinCount(hand);
  if (current >= expected) {
    return { hand, addedTo: null };
  }

  const baseUsage = countBaseTileUsage(hand);
  if ((baseUsage.get(normalizeTile(tile)) ?? 0) >= 4) {
    return { hand, addedTo: null };
  }

  const added = createEditableTile(tile);
  if (hand.winTile === null && hand.closedTiles.length >= expected - 1) {
    return {
      hand: {
        ...hand,
        winTile: added,
        winTileUncertain: false,
      },
      addedTo: 'win',
    };
  }

  return {
    hand: {
      ...hand,
      closedTiles: [...hand.closedTiles, added],
    },
    addedTo: 'closed',
  };
}

/** プレビューや編集画面から門前またはあがり牌の 1 枚を削除する */
export function removeTileFromHand(
  hand: EditableHandState,
  target: { readonly kind: 'closed'; readonly index: number } | { readonly kind: 'win' },
): EditableHandState {
  if (target.kind === 'win') {
    if (hand.winTile === null) {
      return hand;
    }
    return {
      ...hand,
      winTile: null,
      winTileUncertain: true,
    };
  }
  if (target.index < 0 || target.index >= hand.closedTiles.length) {
    return hand;
  }
  return {
    ...hand,
    closedTiles: hand.closedTiles.filter((_, i) => i !== target.index),
  };
}

/** 連続入力時の「1 枚戻す」：履歴スロット指定があれば優先し、なければ末尾の牌を取り除く */
export function removeLastTileFromHand(
  hand: EditableHandState,
  preferredSlot?: 'closed' | 'win',
): EditableHandState {
  if (preferredSlot === 'win' && hand.winTile !== null) {
    return {
      ...hand,
      winTile: null,
      winTileUncertain: hand.closedTiles.length > 0,
    };
  }
  if (preferredSlot === 'closed' && hand.closedTiles.length > 0) {
    return {
      ...hand,
      closedTiles: hand.closedTiles.slice(0, -1),
    };
  }
  if (hand.winTile !== null) {
    return {
      ...hand,
      winTile: null,
      winTileUncertain: hand.closedTiles.length > 0,
    };
  }
  if (hand.closedTiles.length > 0) {
    return {
      ...hand,
      closedTiles: hand.closedTiles.slice(0, -1),
    };
  }
  return hand;
}

/**
 * 牌コードを麻雀の理牌順（萬子 → 筒子 → 索子 → 字牌、各スート昇順、同数5は通常5→赤5）で比較する
 */
export function compareTileCode(a: TileCode, b: TileCode): number {
  const indexDiff = tileToIndex(a) - tileToIndex(b);
  if (indexDiff !== 0) {
    return indexDiff;
  }
  return (isRedTile(a) ? 1 : 0) - (isRedTile(b) ? 1 : 0);
}

/**
 * EditableTile 配列を理牌順へ非破壊ソートする
 */
export function sortTilesForDisplay(
  tiles: readonly EditableTile[],
): EditableTile[] {
  return [...tiles].sort((a, b) => compareTileCode(a.tile, b.tile));
}

/** 手牌・あがり牌・副露・北抜き・表裏ドラ表示牌を含む物理牌の基準牌使用枚数マップを返す */
export function countTotalPhysicalTileUsage(
  hand: EditableHandState,
  playerCount: PlayerCount,
): Map<BaseTileCode, number> {
  const counts = countBaseTileUsage(hand);
  if (playerCount === 3 && hand.kitaCount > 0) {
    counts.set('4z', (counts.get('4z') ?? 0) + hand.kitaCount);
  }
  for (const tile of hand.doraIndicators) {
    if (isValidTileCode(tile)) {
      const base = normalizeTile(tile);
      counts.set(base, (counts.get(base) ?? 0) + 1);
    }
  }
  for (const tile of hand.uraDoraIndicators) {
    if (isValidTileCode(tile)) {
      const base = normalizeTile(tile);
      counts.set(base, (counts.get(base) ?? 0) + 1);
    }
  }
  return counts;
}

/** 三人打ちモード時の禁止牌（2m〜8m, 0m）およびチー副露の混入有無を判定する */
export function hasSanmaViolations(hand: EditableHandState): {
  readonly hasForbiddenTiles: boolean;
  readonly hasChiMeld: boolean;
} {
  const hasForbiddenTiles = collectEditableTileCodes(hand).some((t) =>
    isSanmaForbiddenTile(t),
  );
  const hasChiMeld = hand.melds.some((m) => m.type === 'chi');
  return { hasForbiddenTiles, hasChiMeld };
}

/** 四人打ち⇔三人打ち切替時に矛盾する非表示状態（四麻での kitaCount や三麻での北家・禁止ドラ表示牌）を正規化する */
export function sanitizeStateForPlayerCount(
  hand: EditableHandState,
  draft: DraftRoundContext,
  playerCount: PlayerCount,
): {
  readonly hand: EditableHandState;
  readonly draft: DraftRoundContext;
} {
  if (playerCount === 4) {
    const nextHand =
      hand.kitaCount !== 0 ? { ...hand, kitaCount: 0 } : hand;
    return { hand: nextHand, draft };
  }

  const nextDora = hand.doraIndicators.filter((t) => !isSanmaForbiddenTile(t));
  const nextUra = hand.uraDoraIndicators.filter(
    (t) => !isSanmaForbiddenTile(t),
  );
  const nextHand =
    nextDora.length !== hand.doraIndicators.length ||
    nextUra.length !== hand.uraDoraIndicators.length
      ? {
          ...hand,
          doraIndicators: nextDora,
          uraDoraIndicators: nextUra,
        }
      : hand;
  const nextDraft =
    draft.seatWind === 'north' ? { ...draft, seatWind: null } : draft;
  return { hand: nextHand, draft: nextDraft };
}

export type SpecialContextFlag =
  | 'ippatsu'
  | 'rinshan'
  | 'haitei'
  | 'tenhou'
  | 'chiihou'
  | 'chankan'
  | 'houtei';

/** 同時成立し得ない特殊役フラグを排他制御付きで切り替える純粋関数 */
export function toggleSpecialContextFlag(
  draft: DraftRoundContext,
  flag: SpecialContextFlag,
  checked: boolean,
): DraftRoundContext {
  if (!checked) {
    return { ...draft, [flag]: false };
  }

  switch (flag) {
    case 'ippatsu':
      return {
        ...draft,
        ippatsu: true,
        rinshan: false,
        tenhou: false,
        chiihou: false,
      };
    case 'rinshan':
      return {
        ...draft,
        rinshan: true,
        haitei: false,
        ippatsu: false,
        tenhou: false,
        chiihou: false,
      };
    case 'haitei':
      return {
        ...draft,
        haitei: true,
        rinshan: false,
        tenhou: false,
        chiihou: false,
      };
    case 'tenhou':
      return {
        ...draft,
        tenhou: true,
        chiihou: false,
        rinshan: false,
        haitei: false,
        ippatsu: false,
        riichi:
          draft.riichi === 'riichi' || draft.riichi === 'double_riichi'
            ? 'none'
            : draft.riichi,
      };
    case 'chiihou':
      return {
        ...draft,
        chiihou: true,
        tenhou: false,
        rinshan: false,
        haitei: false,
        ippatsu: false,
        riichi:
          draft.riichi === 'riichi' || draft.riichi === 'double_riichi'
            ? 'none'
            : draft.riichi,
      };
    case 'chankan':
      return {
        ...draft,
        chankan: true,
        houtei: false,
      };
    case 'houtei':
      return {
        ...draft,
        houtei: true,
        chankan: false,
      };
  }
}

/**
 * 計算結果画面向けに手牌を理牌する（門前手牌を理牌、チー副露も昇順化、あがり牌は右端維持）
 */
export function sortHandForResultDisplay(
  hand: EditableHandState,
): EditableHandState {
  return {
    ...hand,
    closedTiles: sortTilesForDisplay(hand.closedTiles),
    melds: hand.melds.map((meld) =>
      meld.type === 'chi'
        ? { ...meld, tiles: sortTilesForDisplay(meld.tiles) }
        : meld,
    ),
  };
}
