import { getTileNumber, getTileSuit, isRedTile, makeTile, normalizeTile } from './tiles.js';
import type {
  BaseTileCode,
  DoraDetailItem,
  DoraSummary,
  HandInput,
  PlayerCount,
  RoundContext,
  RuleConfig,
  TileCode,
} from './types.js';

/**
 * ドラ表示牌から実際のドラ牌を返す
 * - 数牌: 1〜8 → +1、9 → 1（三麻時は 1m → 9m、9m → 1m）
 * - 風牌: 1z → 2z → 3z → 4z → 1z（北 → 東）
 * - 三元牌: 5z → 6z → 7z → 5z（中 → 白）
 * - 赤ドラ表示牌（0m / 0p / 0s）は 5 として扱い 6 を返す
 */
export function getDoraTileFromIndicator(
  indicator: TileCode,
  playerCount: PlayerCount,
): BaseTileCode {
  const suit = getTileSuit(indicator);
  const num = getTileNumber(indicator);

  if (suit === 'z') {
    if (num >= 1 && num <= 4) {
      const nextWind = num === 4 ? 1 : num + 1;
      return makeTile('z', nextWind);
    }
    const nextDragon = num === 7 ? 5 : num + 1;
    return makeTile('z', nextDragon);
  }

  // 三麻の萬子は 1m と 9m のみのため相互折り返し
  if (playerCount === 3 && suit === 'm') {
    return num === 1 ? '9m' : '1m';
  }

  const nextNum = num === 9 ? 1 : num + 1;
  return makeTile(suit, nextNum);
}

/** 手牌に含まれる全牌を収集する */
export function collectAllHandTiles(hand: HandInput): TileCode[] {
  const tiles: TileCode[] = [...hand.closedTiles, hand.winTile];
  for (const meld of hand.melds) {
    for (const tile of meld.tiles) {
      tiles.push(tile);
    }
  }
  return tiles;
}

/** 表示牌リストからドラ詳細を算出する */
function buildDoraItems(
  indicators: readonly TileCode[],
  baseCounts: ReadonlyMap<BaseTileCode, number>,
  playerCount: PlayerCount,
): { items: DoraDetailItem[]; total: number } {
  const items: DoraDetailItem[] = [];
  let total = 0;
  for (const indicator of indicators) {
    const doraTile = getDoraTileFromIndicator(indicator, playerCount);
    const count = baseCounts.get(doraTile) ?? 0;
    items.push({ indicator, doraTile, count });
    total += count;
  }
  return { items, total };
}

/**
 * 表ドラ・裏ドラ・赤ドラ・三麻抜きドラ（北）を集計する
 * 三麻では抜きドラ（北）も 4z としてドラ対象に含める
 */
export function calculateDora(
  hand: HandInput,
  context: RoundContext,
  rule: RuleConfig,
): DoraSummary {
  const allTiles = collectAllHandTiles(hand);
  const kitaCount = rule.playerCount === 3 ? (hand.kitaCount ?? 0) : 0;

  const baseCounts = new Map<BaseTileCode, number>();
  let redCount = 0;
  for (const tile of allTiles) {
    const base = normalizeTile(tile);
    baseCounts.set(base, (baseCounts.get(base) ?? 0) + 1);
    if (rule.redDora && isRedTile(tile)) {
      redCount += 1;
    }
  }

  // 三麻で抜いた北（4z）も北ドラ表示時の対象枚数に含める
  if (kitaCount > 0) {
    baseCounts.set('4z', (baseCounts.get('4z') ?? 0) + kitaCount);
  }

  const omoteIndicators = hand.doraIndicators ?? [];
  const omoteResult = buildDoraItems(omoteIndicators, baseCounts, rule.playerCount);

  const isRiichi = context.riichi === 'riichi' || context.riichi === 'double_riichi';
  const uraIndicators = isRiichi ? (hand.uraDoraIndicators ?? []) : [];
  const uraResult = buildDoraItems(uraIndicators, baseCounts, rule.playerCount);

  const totalDora = omoteResult.total + uraResult.total + redCount + kitaCount;

  return {
    omote: omoteResult.items,
    ura: uraResult.items,
    omoteCount: omoteResult.total,
    uraCount: uraResult.total,
    redCount,
    kitaCount,
    totalDora,
  };
}
