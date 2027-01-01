import {
  getTileName,
  getTileNumber,
  getTileSuit,
  isHonor,
  isSanmaForbiddenTile,
  isValidTileCode,
  normalizeTile,
} from './tiles.js';
import type {
  BaseTileCode,
  HandInput,
  Meld,
  RoundContext,
  RuleConfig,
  TileCode,
  ValidationError,
} from './types.js';

const MAX_DORA_INDICATORS = 5;

/** 単一牌のコード妥当性・三麻禁止チェック */
function checkTileAllowed(
  tile: TileCode,
  rule: RuleConfig,
): ValidationError | null {
  if (!isValidTileCode(tile)) {
    return {
      code: 'INVALID_TILE_CODE',
      message: `無効な牌コードが含まれています: ${String(tile)}`,
      tile,
    };
  }
  if (rule.playerCount === 3 && isSanmaForbiddenTile(tile)) {
    return {
      code: 'FORBIDDEN_SANMA_TILE',
      message: `三人打ちでは${getTileName(tile)}（2m〜8m・赤5m）は使用できません。`,
      tile,
    };
  }
  return null;
}

/** 副露ブロックの妥当性を検証する */
function validateMeld(meld: Meld, rule: RuleConfig): ValidationError | null {
  for (const tile of meld.tiles) {
    const tileErr = checkTileAllowed(tile, rule);
    if (tileErr !== null) {
      return tileErr;
    }
  }

  if (meld.type === 'chi') {
    if (rule.playerCount === 3) {
      return {
        code: 'INVALID_MELD',
        message: '三人打ちではチーはできません。',
      };
    }
    if (meld.tiles.length !== 3) {
      return {
        code: 'INVALID_MELD',
        message: 'チーは 3 枚で構成してください。',
      };
    }
    const [t0, t1, t2] = meld.tiles;
    if (t0 === undefined || t1 === undefined || t2 === undefined) {
      return {
        code: 'INVALID_MELD',
        message: 'チーは 3 枚で構成してください。',
      };
    }
    if (isHonor(t0) || isHonor(t1) || isHonor(t2)) {
      return {
        code: 'INVALID_MELD',
        message: '字牌でチーはできません。',
      };
    }
    const s0 = getTileSuit(t0);
    if (s0 !== getTileSuit(t1) || s0 !== getTileSuit(t2)) {
      return {
        code: 'INVALID_MELD',
        message: 'チーは同じ種類の数牌で構成してください。',
      };
    }
    const nums = [getTileNumber(t0), getTileNumber(t1), getTileNumber(t2)].sort(
      (a, b) => a - b,
    );
    if (
      nums[0] === undefined ||
      nums[1] === undefined ||
      nums[2] === undefined ||
      nums[1] !== nums[0] + 1 ||
      nums[2] !== nums[0] + 2
    ) {
      return {
        code: 'INVALID_MELD',
        message: 'チーは連続する 3 枚の数字で構成してください。',
      };
    }
    return null;
  }

  if (meld.type === 'pon') {
    if (meld.tiles.length !== 3) {
      return {
        code: 'INVALID_MELD',
        message: 'ポンは 3 枚で構成してください。',
      };
    }
    const first = meld.tiles[0];
    if (first === undefined) {
      return {
        code: 'INVALID_MELD',
        message: 'ポンは 3 枚で構成してください。',
      };
    }
    const base = normalizeTile(first);
    if (!meld.tiles.every((t) => normalizeTile(t) === base)) {
      return {
        code: 'INVALID_MELD',
        message: 'ポンは同じ種類の牌 3 枚で構成してください。',
      };
    }
    return null;
  }

  // minkan / kakan / ankan
  if (meld.tiles.length !== 4) {
    return {
      code: 'INVALID_MELD',
      message: 'カンは 4 枚で構成してください。',
    };
  }
  const first = meld.tiles[0];
  if (first === undefined) {
    return {
      code: 'INVALID_MELD',
      message: 'カンは 4 枚で構成してください。',
    };
  }
  const base = normalizeTile(first);
  if (!meld.tiles.every((t) => normalizeTile(t) === base)) {
    return {
      code: 'INVALID_MELD',
      message: 'カンは同じ種類の牌 4 枚で構成してください。',
    };
  }
  return null;
}

/** 場況コンテキストの整合性を検証する */
function validateContext(
  hand: HandInput,
  context: RoundContext,
  rule: RuleConfig,
): ValidationError | null {
  const honba = context.honba ?? 0;
  if (!Number.isInteger(honba) || honba < 0) {
    return {
      code: 'INVALID_CONTEXT',
      message: '本場数は 0 以上の整数を指定してください。',
    };
  }
  const riichiSticks = context.riichiSticks ?? 0;
  if (!Number.isInteger(riichiSticks) || riichiSticks < 0) {
    return {
      code: 'INVALID_CONTEXT',
      message: 'リーチ棒の本数は 0 以上の整数を指定してください。',
    };
  }

  if (context.isDealer && context.seatWind !== 'east') {
    return {
      code: 'INVALID_CONTEXT',
      message: '親（東家）の場合、自風は東にしてください。',
    };
  }
  if (!context.isDealer && context.seatWind === 'east') {
    return {
      code: 'INVALID_CONTEXT',
      message: '子の場合、自風は東以外にしてください。',
    };
  }
  if (rule.playerCount === 3 && context.seatWind === 'north') {
    return {
      code: 'INVALID_CONTEXT',
      message: '三人打ちでは自風に北（北家）は指定できません。',
    };
  }

  const isMenzen = hand.melds.every((m) => m.type === 'ankan');
  const riichi = context.riichi ?? 'none';
  if (riichi !== 'none' && !isMenzen) {
    return {
      code: 'INVALID_CONTEXT',
      message: '鳴き（副露）がある手牌ではリーチできません。',
    };
  }
  if (context.ippatsu && riichi === 'none') {
    return {
      code: 'INVALID_CONTEXT',
      message: 'リーチしていない場合は一発を設定できません。',
    };
  }

  if (context.winType === 'ron') {
    if (context.rinshan || context.haitei || context.tenhou || context.chiihou) {
      return {
        code: 'INVALID_CONTEXT',
        message: 'ロン和了では嶺上開花・海底摸月・天和・地和は設定できません。',
      };
    }
    if (context.chankan && context.houtei) {
      return {
        code: 'INVALID_CONTEXT',
        message: '槍槓と河底撈魚は同時に成立しません。',
      };
    }
  } else {
    if (context.chankan || context.houtei) {
      return {
        code: 'INVALID_CONTEXT',
        message: 'ツモ和了では槍槓・河底撈魚は設定できません。',
      };
    }
    if (context.rinshan && context.haitei) {
      return {
        code: 'INVALID_CONTEXT',
        message: '嶺上開花と海底摸月は同時に成立しません。',
      };
    }
  }

  if (context.ippatsu && context.rinshan) {
    return {
      code: 'INVALID_CONTEXT',
      message: '一発と嶺上開花は同時に成立しません（カンや北抜きで一発は消えます）。',
    };
  }

  const kitaCount = rule.playerCount === 3 ? (hand.kitaCount ?? 0) : 0;

  if (context.tenhou || context.chiihou) {
    if (hand.melds.length > 0 || kitaCount > 0) {
      return {
        code: 'INVALID_CONTEXT',
        message: '副露や北抜きがある手牌では天和・地和は成立しません。',
      };
    }
    if (riichi !== 'none' || context.ippatsu || context.rinshan || context.haitei) {
      return {
        code: 'INVALID_CONTEXT',
        message: '天和・地和はリーチ・一発・嶺上開花・海底摸月と同時に成立しません。',
      };
    }
  }
  if (context.tenhou && !context.isDealer) {
    return {
      code: 'INVALID_CONTEXT',
      message: '天和は親（東家）のみ成立します。',
    };
  }
  if (context.chiihou && context.isDealer) {
    return {
      code: 'INVALID_CONTEXT',
      message: '地和は子のみ成立します。',
    };
  }

  const hasKan = hand.melds.some(
    (m) => m.type === 'minkan' || m.type === 'kakan' || m.type === 'ankan',
  );
  if (context.rinshan && !hasKan && kitaCount === 0) {
    return {
      code: 'INVALID_CONTEXT',
      message: '嶺上開花にはカン（または三麻の北抜き）が必要です。',
    };
  }

  if (rule.playerCount !== 3 && (hand.kitaCount ?? 0) > 0) {
    return {
      code: 'INVALID_CONTEXT',
      message: '四人打ちでは抜きドラ（北）は設定できません。',
    };
  }
  const rawKita = hand.kitaCount ?? 0;
  if (!Number.isInteger(rawKita) || rawKita < 0 || rawKita > 4) {
    return {
      code: 'INVALID_CONTEXT',
      message: '抜きドラ（北）の枚数は 0〜4 の整数を指定してください。',
    };
  }

  const doraIndicators = hand.doraIndicators ?? [];
  const uraIndicators = hand.uraDoraIndicators ?? [];
  if (doraIndicators.length > MAX_DORA_INDICATORS) {
    return {
      code: 'INVALID_CONTEXT',
      message: '表ドラ表示牌は最大 5 枚までです。',
    };
  }
  if (uraIndicators.length > MAX_DORA_INDICATORS) {
    return {
      code: 'INVALID_CONTEXT',
      message: '裏ドラ表示牌は最大 5 枚までです。',
    };
  }

  for (const tile of doraIndicators) {
    const err = checkTileAllowed(tile, rule);
    if (err !== null) {
      return err;
    }
  }
  for (const tile of uraIndicators) {
    const err = checkTileAllowed(tile, rule);
    if (err !== null) {
      return err;
    }
  }

  return null;
}

/**
 * 入力手牌・場況・ルールの妥当性を検証する
 * エラーがない場合は null を返す
 */
export function validateScoreInput(
  hand: HandInput,
  context: RoundContext,
  rule: RuleConfig,
): ValidationError | null {
  if (hand.melds.length > 4) {
    return {
      code: 'INVALID_MELD',
      message: '副露は最大 4 組までです。',
    };
  }

  const winTileErr = checkTileAllowed(hand.winTile, rule);
  if (winTileErr !== null) {
    return winTileErr;
  }
  for (const tile of hand.closedTiles) {
    const err = checkTileAllowed(tile, rule);
    if (err !== null) {
      return err;
    }
  }
  for (const meld of hand.melds) {
    const err = validateMeld(meld, rule);
    if (err !== null) {
      return err;
    }
  }

  // 手牌枚数整合性（副露は槓子でも 3 枚換算で合計 14 枚）
  const expectedTotal = hand.closedTiles.length + hand.melds.length * 3 + 1;
  if (expectedTotal !== 14) {
    return {
      code: 'INVALID_HAND_TILE_COUNT',
      message: `手牌枚数が不正です（現在 ${expectedTotal} 枚換算、14 枚である必要があります）。`,
    };
  }

  const contextErr = validateContext(hand, context, rule);
  if (contextErr !== null) {
    return contextErr;
  }

  // 同種 5 枚以上チェック（門前 + 和了牌 + 全副露 + 三麻北抜き）
  const counts = new Map<BaseTileCode, number>();
  const addCount = (tile: TileCode): ValidationError | null => {
    const base = normalizeTile(tile);
    const next = (counts.get(base) ?? 0) + 1;
    counts.set(base, next);
    if (next > 4) {
      return {
        code: 'TILE_COUNT_EXCEEDED',
        message: `${getTileName(base)}が 5 枚以上含まれています（同種牌は最大 4 枚までです）。`,
        tile: base,
      };
    }
    return null;
  };

  for (const tile of hand.closedTiles) {
    const err = addCount(tile);
    if (err !== null) return err;
  }
  {
    const err = addCount(hand.winTile);
    if (err !== null) return err;
  }
  for (const meld of hand.melds) {
    for (const tile of meld.tiles) {
      const err = addCount(tile);
      if (err !== null) return err;
    }
  }

  const kitaCount = rule.playerCount === 3 ? (hand.kitaCount ?? 0) : 0;
  for (let i = 0; i < kitaCount; i += 1) {
    const err = addCount('4z');
    if (err !== null) return err;
  }

  // 王牌の表ドラ・裏ドラ表示牌も物理的な同種 4 枚上限に含めて検証する
  for (const tile of hand.doraIndicators ?? []) {
    const err = addCount(tile);
    if (err !== null) return err;
  }
  for (const tile of hand.uraDoraIndicators ?? []) {
    const err = addCount(tile);
    if (err !== null) return err;
  }

  return null;
}
