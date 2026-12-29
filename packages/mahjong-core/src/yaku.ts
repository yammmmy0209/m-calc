import type { DecomposedMentsu, HandInterpretation } from './decompose.js';
import {
  GREEN_TILES,
  getTileNumber,
  getTileSuit,
  isDragon,
  isHonor,
  isSimple,
  isTerminal,
  isWind,
  isYaochuu,
  normalizeTile,
  windToTile,
} from './tiles.js';
import type { BaseTileCode, HandInput, RoundContext, RuleConfig, YakuDetail } from './types.js';

/** 役評価の結果 */
export interface YakuEvaluation {
  readonly yaku: readonly YakuDetail[];
  readonly isYakuman: boolean;
  readonly yakumanMultiplier: number;
  readonly hasPinfu: boolean;
}

/** 刻子・槓子かどうか */
function isTripletOrQuad(mentsu: DecomposedMentsu): boolean {
  return mentsu.kind !== 'shuntsu';
}

/** 槓子かどうか */
function isQuad(mentsu: DecomposedMentsu): boolean {
  return mentsu.kind === 'ankan' || mentsu.kind === 'minkan' || mentsu.kind === 'kakan';
}

/** 暗刻・暗槓かどうか */
function isConcealedTriplet(mentsu: DecomposedMentsu): boolean {
  return mentsu.kind === 'ankou' || mentsu.kind === 'ankan';
}

/** 面子を構成する基準牌一覧（先頭〜末尾の代表チェック用） */
function getMentsuTiles(mentsu: DecomposedMentsu): BaseTileCode[] {
  if (mentsu.kind === 'shuntsu') {
    const suit = getTileSuit(mentsu.tile);
    const num = getTileNumber(mentsu.tile);
    return [
      `${num}${suit}` as BaseTileCode,
      `${num + 1}${suit}` as BaseTileCode,
      `${num + 2}${suit}` as BaseTileCode,
    ];
  }
  return [mentsu.tile];
}

/** 和了解釈から手牌に含まれる基準牌の集合を得る */
function getAllBaseTilesFromHand(hand: HandInput): BaseTileCode[] {
  const tiles: BaseTileCode[] = [
    ...hand.closedTiles.map((t) => normalizeTile(t)),
    normalizeTile(hand.winTile),
  ];
  for (const meld of hand.melds) {
    for (const tile of meld.tiles) {
      tiles.push(normalizeTile(tile));
    }
  }
  return tiles;
}

/** 九蓮宝燈（通常 / 純正）を判定する */
function checkChuurenPoutou(hand: HandInput): 'none' | 'chuuren' | 'junsei' {
  if (hand.melds.length > 0) {
    return 'none';
  }
  const all14 = [
    ...hand.closedTiles.map((t) => normalizeTile(t)),
    normalizeTile(hand.winTile),
  ];
  const suit = getTileSuit(all14[0]!);
  if (suit === 'z') {
    return 'none';
  }
  if (!all14.every((t) => getTileSuit(t) === suit)) {
    return 'none';
  }

  const required = [0, 3, 1, 1, 1, 1, 1, 1, 1, 3];
  const counts14 = new Array<number>(10).fill(0);
  for (const t of all14) {
    const n = getTileNumber(t);
    counts14[n] = (counts14[n] ?? 0) + 1;
  }
  for (let n = 1; n <= 9; n += 1) {
    if ((counts14[n] ?? 0) < required[n]!) {
      return 'none';
    }
  }

  // 和了牌を除いた 13 枚がちょうど [3,1,1,1,1,1,1,1,3] なら純正九蓮宝燈
  const counts13 = [...counts14];
  const winNum = getTileNumber(hand.winTile);
  counts13[winNum] = (counts13[winNum] ?? 0) - 1;
  let isJunsei = true;
  for (let n = 1; n <= 9; n += 1) {
    if ((counts13[n] ?? 0) !== required[n]!) {
      isJunsei = false;
      break;
    }
  }
  return isJunsei ? 'junsei' : 'chuuren';
}

/** 役満を判定する */
function evaluateYakuman(
  interpretation: HandInterpretation,
  hand: HandInput,
  context: RoundContext,
  rule: RuleConfig,
): YakuDetail[] {
  const yakuman: YakuDetail[] = [];
  const allTiles = getAllBaseTilesFromHand(hand);

  const pushYakuman = (
    id: string,
    name: string,
    reading: string,
    description: string,
    isDoubleCandidate = false,
  ): void => {
    const multiplier = isDoubleCandidate && rule.doubleYakuman ? 2 : 1;
    yakuman.push({
      id,
      name,
      reading,
      han: multiplier * 13,
      description,
      isYakuman: true,
      yakumanMultiplier: multiplier,
    });
  };

  // 天和 / 地和
  if (context.tenhou) {
    pushYakuman(
      'tenhou',
      '天和',
      'てんほう',
      '親が配牌の時点ですでにあがっている伝説の役満です。',
    );
  }
  if (context.chiihou) {
    pushYakuman(
      'chiihou',
      '地和',
      'ちーほう',
      '子が鳴きのない最初のツモであがる役満です。',
    );
  }

  // 国士無双 / 十三面待ち
  if (interpretation.handForm === 'kokushi') {
    if (interpretation.waitType === 'kokushi_13') {
      pushYakuman(
        'kokushi_13',
        '国士無双十三面待ち',
        'こくしむそうじゅうさんめんまち',
        '1と9と字牌を13種すべて1枚ずつ揃えた全種待ちの最高形です。',
        true,
      );
    } else {
      pushYakuman(
        'kokushi',
        '国士無双',
        'こくしむそう',
        '1と9と字牌の全13種類を1枚ずつとどれか1枚を重ねて作る役満です。',
      );
    }
  }

  // 四暗刻 / 四暗刻単騎
  if (interpretation.handForm === 'standard') {
    const concealedCount = interpretation.mentsu.filter(isConcealedTriplet).length;
    if (concealedCount === 4) {
      if (interpretation.waitType === 'tanki') {
        pushYakuman(
          'suuankou_tanki',
          '四暗刻単騎',
          'すーあんこうたんき',
          '4つの暗刻を完成させたうえでの単騎待ちの最高形です。',
          true,
        );
      } else {
        pushYakuman(
          'suuankou',
          '四暗刻',
          'すーあんこう',
          '鳴かずに同じ牌3枚組を4つ揃えて作る役満です。',
        );
      }
    }

    // 四槓子
    if (interpretation.mentsu.filter(isQuad).length === 4) {
      pushYakuman(
        'suukantsu',
        '四槓子',
        'すーかんつ',
        'カンを4回行って作る非常に珍しい役満です。',
      );
    }

    // 大三元
    const dragonTriplets = interpretation.mentsu.filter(
      (m) => isTripletOrQuad(m) && isDragon(m.tile),
    ).length;
    if (dragonTriplets === 3) {
      pushYakuman(
        'daisangen',
        '大三元',
        'だいさんげん',
        '白・發・中の3種類すべてを3枚以上揃えた役満です。',
      );
    }

    // 大四喜 / 小四喜
    const windTriplets = interpretation.mentsu.filter(
      (m) => isTripletOrQuad(m) && isWind(m.tile),
    ).length;
    const isWindPair = interpretation.pair !== undefined && isWind(interpretation.pair);
    if (windTriplets === 4) {
      pushYakuman(
        'daisuushii',
        '大四喜',
        'だいすーしー',
        '東・南・西・北すべてを3枚以上揃えた役満です。',
        true,
      );
    } else if (windTriplets === 3 && isWindPair) {
      pushYakuman(
        'shousuushii',
        '小四喜',
        'しょうすーしー',
        '風牌のうち3種を3枚以上、残る1種を雀頭にした役満です。',
      );
    }

    // 九蓮宝燈 / 純正九蓮宝燈
    const chuuren = checkChuurenPoutou(hand);
    if (chuuren === 'junsei') {
      pushYakuman(
        'junsei_chuuren',
        '純正九蓮宝燈',
        'じゅんせいちゅうれんぽうとう',
        '1〜9のどれを引いてもあがれる9面待ちの九蓮宝燈です。',
        true,
      );
    } else if (chuuren === 'chuuren') {
      pushYakuman(
        'chuuren',
        '九蓮宝燈',
        'ちゅうれんぽうとう',
        '同じスートだけで1112345678999+1枚を鳴かずに揃えた役満です。',
      );
    }
  }

  // 字一色（通常形・七対子両対応）
  if (allTiles.every((t) => isHonor(t))) {
    pushYakuman(
      'tsuuiisou',
      '字一色',
      'つーいーそう',
      'すべての牌が字牌だけで構成された役満です。',
    );
  }

  // 清老頭（通常形のみ・実質4面子1雀頭）
  if (interpretation.handForm === 'standard' && allTiles.every((t) => isTerminal(t))) {
    pushYakuman(
      'chinroutou',
      '清老頭',
      'ちんろうとう',
      'すべての牌が1と9の数字牌だけで構成された役満です。',
    );
  }

  // 緑一色
  if (allTiles.every((t) => GREEN_TILES.has(t))) {
    pushYakuman(
      'ryuuiisou',
      '緑一色',
      'りゅーいーそう',
      '緑色の牌（2・3・4・6・8索と發）だけで構成された役満です。',
    );
  }

  if (yakuman.length === 0) {
    return [];
  }

  if (!rule.multipleYakuman) {
    let best = yakuman[0]!;
    for (const item of yakuman) {
      if ((item.yakumanMultiplier ?? 1) > (best.yakumanMultiplier ?? 1)) {
        best = item;
      }
    }
    return [best];
  }

  return yakuman;
}

/** 順子の先頭牌リストから一盃口/二盃口のペア数を数える */
function countIdenticalShuntsuPairs(shuntsuList: readonly DecomposedMentsu[]): number {
  const counts = new Map<BaseTileCode, number>();
  for (const m of shuntsuList) {
    counts.set(m.tile, (counts.get(m.tile) ?? 0) + 1);
  }
  let pairs = 0;
  for (const count of counts.values()) {
    pairs += Math.floor(count / 2);
  }
  return pairs;
}

/** 三色同順 / 三色同刻を判定する */
function hasSanshoku(mentsuList: readonly DecomposedMentsu[]): boolean {
  const byNumber = new Map<number, Set<string>>();
  for (const m of mentsuList) {
    const suit = getTileSuit(m.tile);
    if (suit === 'z') continue;
    const num = getTileNumber(m.tile);
    let set = byNumber.get(num);
    if (set === undefined) {
      set = new Set<string>();
      byNumber.set(num, set);
    }
    set.add(suit);
  }
  for (const suits of byNumber.values()) {
    if (suits.has('m') && suits.has('p') && suits.has('s')) {
      return true;
    }
  }
  return false;
}

/** 一気通貫を判定する */
function hasIttsuu(shuntsuList: readonly DecomposedMentsu[]): boolean {
  const bySuit = new Map<string, Set<number>>();
  for (const m of shuntsuList) {
    const suit = getTileSuit(m.tile);
    const num = getTileNumber(m.tile);
    let set = bySuit.get(suit);
    if (set === undefined) {
      set = new Set<number>();
      bySuit.set(suit, set);
    }
    set.add(num);
  }
  for (const nums of bySuit.values()) {
    if (nums.has(1) && nums.has(4) && nums.has(7)) {
      return true;
    }
  }
  return false;
}

/** 雀頭が役牌かどうか */
function isValuePair(pair: BaseTileCode | undefined, context: RoundContext): boolean {
  if (pair === undefined) return false;
  return (
    isDragon(pair) ||
    pair === windToTile(context.roundWind) ||
    pair === windToTile(context.seatWind)
  );
}

/**
 * 1 つの和了解釈に対して成立役・役満判定・平和有無を評価する
 * 排他・上位包含制御および門前限定・食い下がり規則を適用済み
 */
export function evaluateYaku(
  interpretation: HandInterpretation,
  hand: HandInput,
  context: RoundContext,
  rule: RuleConfig,
): YakuEvaluation {
  // 1. 役満判定（成立時は通常役・ドラを加算しない）
  const yakumanList = evaluateYakuman(interpretation, hand, context, rule);
  if (yakumanList.length > 0) {
    const totalMultiplier = yakumanList.reduce(
      (sum, y) => sum + (y.yakumanMultiplier ?? 1),
      0,
    );
    return {
      yaku: yakumanList,
      isYakuman: true,
      yakumanMultiplier: totalMultiplier,
      hasPinfu: false,
    };
  }

  const yaku: YakuDetail[] = [];
  const { isMenzen, handForm, mentsu, pair, waitType } = interpretation;
  const allTiles = getAllBaseTilesFromHand(hand);

  // 2. 状況役（排他制御含む）
  const riichi = context.riichi ?? 'none';
  if (isMenzen && riichi === 'double_riichi') {
    yaku.push({
      id: 'double_riichi',
      name: 'ダブル立直',
      reading: 'だぶるりーち',
      han: 2,
      description: '1巡目の最初のツモで宣言した立直です。',
      isYakuman: false,
    });
  } else if (isMenzen && riichi === 'riichi') {
    yaku.push({
      id: 'riichi',
      name: '立直',
      reading: 'りーち',
      han: 1,
      description: '鳴かずにあと1枚であがれる状態（聴牌）を宣言した役です。',
      isYakuman: false,
    });
  }

  if (isMenzen && riichi !== 'none' && context.ippatsu) {
    yaku.push({
      id: 'ippatsu',
      name: '一発',
      reading: 'いっぱつ',
      han: 1,
      description: '立直後、誰の鳴きもなく1巡以内にあがったボーナス役です。',
      isYakuman: false,
    });
  }

  if (isMenzen && context.winType === 'tsumo') {
    yaku.push({
      id: 'tsumo',
      name: '門前清自摸和',
      reading: 'めんぜんちんつもほー',
      han: 1,
      description: '一度も鳴かずに自分で最後の牌を引いてあがった役です。',
      isYakuman: false,
    });
  }

  if (context.winType === 'tsumo' && context.rinshan) {
    yaku.push({
      id: 'rinshan',
      name: '嶺上開花',
      reading: 'りんしゃんかいほう',
      han: 1,
      description: 'カン（または北抜き）の補充牌であがった役です。',
      isYakuman: false,
    });
  }

  if (context.winType === 'ron' && context.chankan) {
    yaku.push({
      id: 'chankan',
      name: '槍槓',
      reading: 'ちゃんかん',
      han: 1,
      description: '相手が加槓した牌をロンしてあがった役です。',
      isYakuman: false,
    });
  }

  if (context.winType === 'tsumo' && context.haitei) {
    yaku.push({
      id: 'haitei',
      name: '海底摸月',
      reading: 'はいていもーゆえ',
      han: 1,
      description: '山の最後の1枚を引いてツモあがりした役です。',
      isYakuman: false,
    });
  }

  if (context.winType === 'ron' && context.houtei) {
    yaku.push({
      id: 'houtei',
      name: '河底撈魚',
      reading: 'ほーていらおゆい',
      han: 1,
      description: 'その局の最後の捨て牌をロンしてあがった役です。',
      isYakuman: false,
    });
  }

  // 3. 断么九（七対子・通常形両対応、食いタン制御）
  const isAllSimple = allTiles.every((t) => isSimple(t));
  if (isAllSimple && (isMenzen || rule.kuitan)) {
    yaku.push({
      id: 'tanyao',
      name: '断么九',
      reading: 'たんやお',
      han: 1,
      description: '1・9・字牌を使わず、2〜8の数字牌だけで揃えた役です。',
      isYakuman: false,
    });
  }

  // 4. 染め手（清一色 > 混一色）
  const suitsPresent = new Set<string>();
  let hasHonorTile = false;
  for (const t of allTiles) {
    const suit = getTileSuit(t);
    if (suit === 'z') {
      hasHonorTile = true;
    } else {
      suitsPresent.add(suit);
    }
  }
  if (suitsPresent.size === 1 && !hasHonorTile) {
    yaku.push({
      id: 'chinitsu',
      name: '清一色',
      reading: 'ちんいつ',
      han: isMenzen ? 6 : 5,
      description: '1種類の数字牌だけで手牌をすべて揃えた大役です。',
      isYakuman: false,
    });
  } else if (suitsPresent.size === 1 && hasHonorTile) {
    yaku.push({
      id: 'honitsu',
      name: '混一色',
      reading: 'ほんいつ',
      han: isMenzen ? 3 : 2,
      description: '1種類の数字牌と字牌だけで揃えた役です。',
      isYakuman: false,
    });
  }

  // 5. 混老頭（七対子・通常形両対応、チャンタと排他）
  const isAllYaochuu = allTiles.every((t) => isYaochuu(t));
  if (isAllYaochuu) {
    yaku.push({
      id: 'honroutou',
      name: '混老頭',
      reading: 'ほんろうとう',
      han: 2,
      description: '1・9・字牌だけで構成した役です。',
      isYakuman: false,
    });
  }

  // 6. 七対子専用
  if (handForm === 'chiitoitsu') {
    yaku.push({
      id: 'chiitoitsu',
      name: '七対子',
      reading: 'ちーといつ',
      han: 2,
      description: '同じ牌2枚のペアを7組揃えた特別な形です。',
      isYakuman: false,
    });
    return { yaku, isYakuman: false, yakumanMultiplier: 0, hasPinfu: false };
  }

  // 7. 通常形（4 面子 1 雀頭）の役
  const shuntsuList = mentsu.filter((m) => m.kind === 'shuntsu');
  const tripletList = mentsu.filter(isTripletOrQuad);
  const concealedTripletCount = mentsu.filter(isConcealedTriplet).length;
  const quadCount = mentsu.filter(isQuad).length;

  // 平和
  const hasPinfu =
    isMenzen &&
    shuntsuList.length === 4 &&
    waitType === 'ryanmen' &&
    !isValuePair(pair, context);
  if (hasPinfu) {
    yaku.push({
      id: 'pinfu',
      name: '平和',
      reading: 'ぴんふ',
      han: 1,
      description: '鳴かずに順子4組・役牌以外の雀頭・両面待ちで揃えた基本役です。',
      isYakuman: false,
    });
  }

  // 二盃口 > 一盃口（門前限定）
  if (isMenzen) {
    const shuntsuPairs = countIdenticalShuntsuPairs(shuntsuList);
    if (shuntsuPairs === 2) {
      yaku.push({
        id: 'ryanpeikou',
        name: '二盃口',
        reading: 'りゃんぺーこー',
        han: 3,
        description: '同じ順子の2組ペアを2セット揃えた上位役です。',
        isYakuman: false,
      });
    } else if (shuntsuPairs === 1) {
      yaku.push({
        id: 'iipeikou',
        name: '一盃口',
        reading: 'いーぺーこー',
        han: 1,
        description: '全く同じ順子を2組揃えた役です。',
        isYakuman: false,
      });
    }
  }

  // 役牌（三元牌・場風・自風。連風牌はそれぞれ1翻で計2翻）
  const roundWindTile = windToTile(context.roundWind);
  const seatWindTile = windToTile(context.seatWind);
  for (const m of tripletList) {
    if (m.tile === '5z') {
      yaku.push({
        id: 'yakuhai_haku',
        name: '役牌・白',
        reading: 'やくはい・はく',
        han: 1,
        description: '白を3枚以上揃えた役です。',
        isYakuman: false,
      });
    } else if (m.tile === '6z') {
      yaku.push({
        id: 'yakuhai_hatsu',
        name: '役牌・發',
        reading: 'やくはい・はつ',
        han: 1,
        description: '發を3枚以上揃えた役です。',
        isYakuman: false,
      });
    } else if (m.tile === '7z') {
      yaku.push({
        id: 'yakuhai_chun',
        name: '役牌・中',
        reading: 'やくはい・ちゅん',
        han: 1,
        description: '中を3枚以上揃えた役です。',
        isYakuman: false,
      });
    }
    if (m.tile === roundWindTile) {
      yaku.push({
        id: 'yakuhai_round_wind',
        name: '場風牌',
        reading: 'ばかぜはい',
        han: 1,
        description: '現在の場風の牌を3枚以上揃えた役です。',
        isYakuman: false,
      });
    }
    if (m.tile === seatWindTile) {
      yaku.push({
        id: 'yakuhai_seat_wind',
        name: '自風牌',
        reading: 'じかぜはい',
        han: 1,
        description: '自分の席の風の牌を3枚以上揃えた役です。',
        isYakuman: false,
      });
    }
  }

  // 小三元
  const dragonTripletCount = tripletList.filter((m) => isDragon(m.tile)).length;
  if (dragonTripletCount === 2 && pair !== undefined && isDragon(pair)) {
    yaku.push({
      id: 'shousangen',
      name: '小三元',
      reading: 'しょうさんげん',
      han: 2,
      description: '白・發・中のうち2種を3枚以上、残り1種を雀頭にした役です。',
      isYakuman: false,
    });
  }

  // 対々和
  if (tripletList.length === 4) {
    yaku.push({
      id: 'toitoi',
      name: '対々和',
      reading: 'といとい',
      han: 2,
      description: '順子を使わず、同じ牌3枚以上の組を4つ揃えた役です。',
      isYakuman: false,
    });
  }

  // 三暗刻
  if (concealedTripletCount === 3) {
    yaku.push({
      id: 'sanankou',
      name: '三暗刻',
      reading: 'さんあんこう',
      han: 2,
      description: '鳴かずに作った同じ牌3枚組が3つある役です。',
      isYakuman: false,
    });
  }

  // 三槓子
  if (quadCount === 3) {
    yaku.push({
      id: 'sankantsu',
      name: '三槓子',
      reading: 'さんかんつ',
      han: 2,
      description: 'カンを3回行った役です。',
      isYakuman: false,
    });
  }

  // 三色同順
  if (hasSanshoku(shuntsuList)) {
    yaku.push({
      id: 'sanshoku_doujun',
      name: '三色同順',
      reading: 'さんしょくどうじゅん',
      han: isMenzen ? 2 : 1,
      description: '萬子・筒子・索子の3種類で同じ並びの順子を揃えた役です。',
      isYakuman: false,
    });
  }

  // 三色同刻
  if (hasSanshoku(tripletList)) {
    yaku.push({
      id: 'sanshoku_doukou',
      name: '三色同刻',
      reading: 'さんしょくどうこう',
      han: 2,
      description: '萬子・筒子・索子の3種類で同じ数字の刻子を揃えた役です。',
      isYakuman: false,
    });
  }

  // 一気通貫
  if (hasIttsuu(shuntsuList)) {
    yaku.push({
      id: 'ittsuu',
      name: '一気通貫',
      reading: 'いっきつうかん',
      han: isMenzen ? 2 : 1,
      description: '同じ種類で123・456・789の順子を揃えた役です。',
      isYakuman: false,
    });
  }

  // 純全帯么九 > 混全帯么九（混老頭とは排他）
  if (!isAllYaochuu && pair !== undefined) {
    const allMentsuHaveYaochuu = mentsu.every((m) =>
      getMentsuTiles(m).some((t) => isYaochuu(t)),
    );
    const allMentsuHaveTerminal = mentsu.every((m) =>
      getMentsuTiles(m).some((t) => isTerminal(t)),
    );
    if (allMentsuHaveTerminal && isTerminal(pair)) {
      yaku.push({
        id: 'junchan',
        name: '純全帯么九',
        reading: 'じゅんちゃん',
        han: isMenzen ? 3 : 2,
        description: 'すべての面子と雀頭に1または9の数字牌が含まれる役です。',
        isYakuman: false,
      });
    } else if (allMentsuHaveYaochuu && isYaochuu(pair)) {
      yaku.push({
        id: 'chanta',
        name: '混全帯么九',
        reading: 'ちゃんた',
        han: isMenzen ? 2 : 1,
        description: 'すべての面子と雀頭に1・9・字牌が含まれる役です。',
        isYakuman: false,
      });
    }
  }

  return {
    yaku,
    isYakuman: false,
    yakumanMultiplier: 0,
    hasPinfu,
  };
}
