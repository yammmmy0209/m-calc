import {
  YAOCHUU_TILES,
  getTileNumber,
  getTileSuit,
  indexToTile,
  normalizeTile,
  tileToIndex,
} from './tiles.js';
import type { BaseTileCode, HandForm, HandInput, Meld, WaitType, WinType } from './types.js';

/** 面子の種別 */
export type MentsuKind = 'shuntsu' | 'ankou' | 'minkou' | 'ankan' | 'minkan' | 'kakan';

/** 分解済みの 1 面子 */
export interface DecomposedMentsu {
  readonly kind: MentsuKind;
  /** 順子の場合は先頭牌、刻子・槓子の場合はその牌 */
  readonly tile: BaseTileCode;
  /** 副露由来かどうか（暗槓は false、シャンポンロン時の明刻は true） */
  readonly isOpen: boolean;
}

/** 1 つの和了解釈 */
export interface HandInterpretation {
  readonly handForm: HandForm;
  readonly waitType: WaitType;
  readonly pair?: BaseTileCode;
  readonly mentsu: readonly DecomposedMentsu[];
  /** 門前手（副露が暗槓のみ、または副露なし）かどうか */
  readonly isMenzen: boolean;
}

const YAOCHUU_INDICES: readonly number[] = YAOCHUU_TILES.map((t) => tileToIndex(t));

/** 副露を DecomposedMentsu へ変換する */
function meldToDecomposed(meld: Meld): DecomposedMentsu {
  const normalized = meld.tiles.map((t) => normalizeTile(t));
  if (meld.type === 'chi') {
    const sorted = [...normalized].sort((a, b) => tileToIndex(a) - tileToIndex(b));
    return {
      kind: 'shuntsu',
      tile: sorted[0]!,
      isOpen: true,
    };
  }
  const tile = normalized[0]!;
  if (meld.type === 'pon') {
    return { kind: 'minkou', tile, isOpen: true };
  }
  if (meld.type === 'ankan') {
    return { kind: 'ankan', tile, isOpen: false };
  }
  if (meld.type === 'kakan') {
    return { kind: 'kakan', tile, isOpen: true };
  }
  return { kind: 'minkan', tile, isOpen: true };
}

/** 手牌配列から 34 種枚数配列を作成する */
function buildCountArray(tiles: readonly BaseTileCode[]): number[] {
  const counts = new Array<number>(34).fill(0);
  for (const tile of tiles) {
    const idx = tileToIndex(tile);
    counts[idx] = (counts[idx] ?? 0) + 1;
  }
  return counts;
}

/** 残りの枚数配列から順子・刻子を再帰列挙する */
function extractMentsu(counts: number[], targetCount: number): DecomposedMentsu[][] {
  if (targetCount === 0) {
    return [[]];
  }

  let first = -1;
  for (let i = 0; i < 34; i += 1) {
    if ((counts[i] ?? 0) > 0) {
      first = i;
      break;
    }
  }
  if (first === -1) {
    return [];
  }

  const results: DecomposedMentsu[][] = [];

  // 刻子として抜く
  if ((counts[first] ?? 0) >= 3) {
    counts[first] = (counts[first] ?? 0) - 3;
    const subResults = extractMentsu(counts, targetCount - 1);
    const tile = indexToTile(first);
    for (const sub of subResults) {
      results.push([{ kind: 'ankou', tile, isOpen: false }, ...sub]);
    }
    counts[first] = (counts[first] ?? 0) + 3;
  }

  // 数牌かつ 1〜7 なら順子として抜く
  if (first < 27) {
    const numInSuit = first % 9;
    if (
      numInSuit <= 6 &&
      (counts[first + 1] ?? 0) > 0 &&
      (counts[first + 2] ?? 0) > 0
    ) {
      counts[first] = (counts[first] ?? 0) - 1;
      counts[first + 1] = (counts[first + 1] ?? 0) - 1;
      counts[first + 2] = (counts[first + 2] ?? 0) - 1;
      const subResults = extractMentsu(counts, targetCount - 1);
      const tile = indexToTile(first);
      for (const sub of subResults) {
        results.push([{ kind: 'shuntsu', tile, isOpen: false }, ...sub]);
      }
      counts[first] = (counts[first] ?? 0) + 1;
      counts[first + 1] = (counts[first + 1] ?? 0) + 1;
      counts[first + 2] = (counts[first + 2] ?? 0) + 1;
    }
  }

  return results;
}

/** 順子の構成牌から待ち種別を判定する */
function getShuntsuWaitType(startTile: BaseTileCode, winTile: BaseTileCode): WaitType | null {
  if (getTileSuit(startTile) !== getTileSuit(winTile)) {
    return null;
  }
  const s = getTileNumber(startTile);
  const w = getTileNumber(winTile);
  if (w === s + 1) {
    return 'kanchan';
  }
  if (w === s) {
    return s === 7 ? 'penchan' : 'ryanmen';
  }
  if (w === s + 2) {
    return s === 1 ? 'penchan' : 'ryanmen';
  }
  return null;
}

/** 重複排除用キーを生成する */
function interpretationKey(interp: HandInterpretation): string {
  const mentsuKey = interp.mentsu
    .map((m) => `${m.kind}:${m.tile}:${m.isOpen ? 'o' : 'c'}`)
    .sort()
    .join(',');
  return `${interp.handForm}|${interp.waitType}|${interp.pair ?? ''}|${mentsuKey}`;
}

/**
 * 手牌を和了解釈（通常形・七対子・国士無双 × 全待ち形）へ分解する
 * 重複した解釈は排除して返却する
 */
export function decomposeHand(hand: HandInput, winType: WinType): HandInterpretation[] {
  const isMenzen = hand.melds.every((m) => m.type === 'ankan');
  const openMentsu = hand.melds.map((m) => meldToDecomposed(m));
  const winTile = normalizeTile(hand.winTile);
  const closedNormalized = [...hand.closedTiles.map((t) => normalizeTile(t)), winTile];
  const counts = buildCountArray(closedNormalized);
  const neededMentsu = 4 - openMentsu.length;

  const seen = new Set<string>();
  const interpretations: HandInterpretation[] = [];

  const pushUnique = (interp: HandInterpretation): void => {
    const key = interpretationKey(interp);
    if (!seen.has(key)) {
      seen.add(key);
      interpretations.push(interp);
    }
  };

  // 1. 通常形（4 面子 1 雀頭）
  for (let pairIdx = 0; pairIdx < 34; pairIdx += 1) {
    if ((counts[pairIdx] ?? 0) < 2) {
      continue;
    }
    const pairTile = indexToTile(pairIdx);
    counts[pairIdx] = (counts[pairIdx] ?? 0) - 2;
    const closedMentsuLists = extractMentsu(counts, neededMentsu);
    counts[pairIdx] = (counts[pairIdx] ?? 0) + 2;

    for (const closedMentsu of closedMentsuLists) {
      // 単騎待ち（雀頭に和了牌が含まれる）
      if (pairTile === winTile) {
        pushUnique({
          handForm: 'standard',
          waitType: 'tanki',
          pair: pairTile,
          mentsu: [...closedMentsu, ...openMentsu],
          isMenzen,
        });
      }

      // 門前各面子に和了牌が含まれるパターンを列挙
      for (let i = 0; i < closedMentsu.length; i += 1) {
        const target = closedMentsu[i]!;
        if (target.kind === 'ankou') {
          if (target.tile === winTile) {
            const adjustedMentsu = [...closedMentsu];
            // シャンポン待ち・ロン時は該当刻子を明刻扱い（符・四暗刻判定のため）
            if (winType === 'ron') {
              adjustedMentsu[i] = {
                kind: 'minkou',
                tile: target.tile,
                isOpen: false,
              };
            }
            pushUnique({
              handForm: 'standard',
              waitType: 'shanpon',
              pair: pairTile,
              mentsu: [...adjustedMentsu, ...openMentsu],
              isMenzen,
            });
          }
        } else if (target.kind === 'shuntsu') {
          const waitType = getShuntsuWaitType(target.tile, winTile);
          if (waitType !== null) {
            pushUnique({
              handForm: 'standard',
              waitType,
              pair: pairTile,
              mentsu: [...closedMentsu, ...openMentsu],
              isMenzen,
            });
          }
        }
      }
    }
  }

  // 2. 七対子（副露なし・異なる 7 種各 2 枚）
  if (hand.melds.length === 0) {
    let pairCount = 0;
    let validChiitoi = true;
    for (let i = 0; i < 34; i += 1) {
      const c = counts[i] ?? 0;
      if (c === 2) {
        pairCount += 1;
      } else if (c !== 0) {
        validChiitoi = false;
        break;
      }
    }
    if (validChiitoi && pairCount === 7) {
      pushUnique({
        handForm: 'chiitoitsu',
        waitType: 'tanki',
        mentsu: [],
        isMenzen: true,
      });
    }
  }

  // 3. 国士無双（副露なし・么九牌 13 種全保有＋いずれか 1 種が 2 枚）
  if (hand.melds.length === 0) {
    const yaochuuSet = new Set(YAOCHUU_INDICES);
    let hasPairTile: BaseTileCode | null = null;
    let validKokushi = true;
    for (let i = 0; i < 34; i += 1) {
      const c = counts[i] ?? 0;
      if (!yaochuuSet.has(i)) {
        if (c !== 0) {
          validKokushi = false;
          break;
        }
      } else if (c === 2) {
        if (hasPairTile !== null) {
          validKokushi = false;
          break;
        }
        hasPairTile = indexToTile(i);
      } else if (c !== 1) {
        validKokushi = false;
        break;
      }
    }
    if (validKokushi && hasPairTile !== null) {
      const waitType: WaitType = winTile === hasPairTile ? 'kokushi_13' : 'kokushi_single';
      pushUnique({
        handForm: 'kokushi',
        waitType,
        pair: hasPairTile,
        mentsu: [],
        isMenzen: true,
      });
    }
  }

  return interpretations;
}
