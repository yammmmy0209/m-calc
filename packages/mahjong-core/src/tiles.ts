import type { BaseTileCode, HonorTile, Suit, TileCode, Wind } from './types.js';

/** 基準 34 種の牌一覧（インデックス 0〜33） */
export const BASE_TILES: readonly BaseTileCode[] = [
  '1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m',
  '1p', '2p', '3p', '4p', '5p', '6p', '7p', '8p', '9p',
  '1s', '2s', '3s', '4s', '5s', '6s', '7s', '8s', '9s',
  '1z', '2z', '3z', '4z', '5z', '6z', '7z',
];

/** 赤ドラを含む全 37 種の牌一覧 */
export const ALL_TILES: readonly TileCode[] = [
  ...BASE_TILES,
  '0m', '0p', '0s',
];

/** 么九牌（1・9・字牌）13 種 */
export const YAOCHUU_TILES: readonly BaseTileCode[] = [
  '1m', '9m', '1p', '9p', '1s', '9s',
  '1z', '2z', '3z', '4z', '5z', '6z', '7z',
];

/** 緑一色に使用可能な 6 種 */
export const GREEN_TILES: ReadonlySet<BaseTileCode> = new Set<BaseTileCode>([
  '2s', '3s', '4s', '6s', '8s', '6z',
]);

const BASE_TILE_TO_INDEX: ReadonlyMap<BaseTileCode, number> = new Map(
  BASE_TILES.map((tile, index) => [tile, index]),
);

const ALL_TILE_SET: ReadonlySet<string> = new Set(ALL_TILES);

const SANMA_FORBIDDEN_SET: ReadonlySet<string> = new Set([
  '2m', '3m', '4m', '5m', '6m', '7m', '8m', '0m',
]);

const RED_TO_BASE: Readonly<Record<string, BaseTileCode>> = {
  '0m': '5m',
  '0p': '5p',
  '0s': '5s',
};

const WIND_TO_TILE_MAP: Readonly<Record<Wind, HonorTile>> = {
  east: '1z',
  south: '2z',
  west: '3z',
  north: '4z',
};

const TILE_NAMES_JA: Readonly<Record<TileCode, string>> = {
  '1m': '一萬', '2m': '二萬', '3m': '三萬', '4m': '四萬', '5m': '五萬',
  '6m': '六萬', '7m': '七萬', '8m': '八萬', '9m': '九萬', '0m': '赤五萬',
  '1p': '一筒', '2p': '二筒', '3p': '三筒', '4p': '四筒', '5p': '五筒',
  '6p': '六筒', '7p': '七筒', '8p': '八筒', '9p': '九筒', '0p': '赤五筒',
  '1s': '一索', '2s': '二索', '3s': '三索', '4s': '四索', '5s': '五索',
  '6s': '六索', '7s': '七索', '8s': '八索', '9s': '九索', '0s': '赤五索',
  '1z': '東', '2z': '南', '3z': '西', '4z': '北',
  '5z': '白', '6z': '發', '7z': '中',
};

const WIND_NAMES_JA: Readonly<Record<Wind, string>> = {
  east: '東',
  south: '南',
  west: '西',
  north: '北',
};

/** 文字列が有効な TileCode かどうか判定する */
export function isValidTileCode(value: string): value is TileCode {
  return ALL_TILE_SET.has(value);
}

/** 赤ドラ（0m / 0p / 0s）かどうか判定する */
export function isRedTile(tile: TileCode): boolean {
  return tile === '0m' || tile === '0p' || tile === '0s';
}

/** 赤ドラを通常 5 の BaseTileCode に正規化する */
export function normalizeTile(tile: TileCode): BaseTileCode {
  const mapped = RED_TO_BASE[tile];
  return mapped !== undefined ? mapped : (tile as BaseTileCode);
}

/** 三麻で使用禁止の牌（2m〜8m, 0m）かどうか判定する */
export function isSanmaForbiddenTile(tile: TileCode): boolean {
  return SANMA_FORBIDDEN_SET.has(tile);
}

/** 牌コードを 34 種インデックス（0〜33）へ変換する */
export function tileToIndex(tile: TileCode): number {
  const base = normalizeTile(tile);
  const idx = BASE_TILE_TO_INDEX.get(base);
  if (idx === undefined) {
    throw new RangeError(`不正な牌コードです: ${tile}`);
  }
  return idx;
}

/** 34 種インデックス（0〜33）から BaseTileCode へ変換する */
export function indexToTile(index: number): BaseTileCode {
  const tile = BASE_TILES[index];
  if (tile === undefined) {
    throw new RangeError(`不正な牌インデックスです: ${index}`);
  }
  return tile;
}

/** スート（m / p / s / z）を取得する */
export function getTileSuit(tile: TileCode): Suit {
  return tile.charAt(1) as Suit;
}

/** 数字（1〜9、赤ドラ 0m/0p/0s は 5）を取得する */
export function getTileNumber(tile: TileCode): number {
  const base = normalizeTile(tile);
  return Number(base.charAt(0));
}

/** 字牌（1z〜7z）かどうか判定する */
export function isHonor(tile: TileCode): boolean {
  return getTileSuit(tile) === 'z';
}

/** 老頭牌（数牌の 1・9）かどうか判定する */
export function isTerminal(tile: TileCode): boolean {
  if (isHonor(tile)) {
    return false;
  }
  const num = getTileNumber(tile);
  return num === 1 || num === 9;
}

/** 么九牌（1・9・字牌）かどうか判定する */
export function isYaochuu(tile: TileCode): boolean {
  return isHonor(tile) || isTerminal(tile);
}

/** 中張牌（数牌の 2〜8）かどうか判定する */
export function isSimple(tile: TileCode): boolean {
  return !isYaochuu(tile);
}

/** 三元牌（白・發・中）かどうか判定する */
export function isDragon(tile: TileCode): boolean {
  return tile === '5z' || tile === '6z' || tile === '7z';
}

/** 風牌（東・南・西・北）かどうか判定する */
export function isWind(tile: TileCode): boolean {
  return tile === '1z' || tile === '2z' || tile === '3z' || tile === '4z';
}

/** 風を字牌コード（1z〜4z）に変換する */
export function windToTile(wind: Wind): HonorTile {
  return WIND_TO_TILE_MAP[wind];
}

/** 牌の日本語表示名を返す */
export function getTileName(tile: TileCode): string {
  return TILE_NAMES_JA[tile];
}

/** 風の日本語表示名を返す */
export function getWindName(wind: Wind): string {
  return WIND_NAMES_JA[wind];
}

/**
 * 数牌スートと数字（1〜9）から BaseTileCode を構築する
 */
export function makeTile(suit: Suit, num: number): BaseTileCode {
  return `${num}${suit}` as BaseTileCode;
}
