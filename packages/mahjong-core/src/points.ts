import type { PaymentBreakdown, RoundContext, RuleConfig, ScoreRank } from './types.js';

/** 点数配分計算の結果 */
export interface PointsCalculationResult {
  readonly basePoints: number;
  readonly rank: ScoreRank;
  readonly rankLabel: string;
  readonly isKazoeYakuman: boolean;
  readonly effectiveYakumanMultiplier: number;
  readonly payment: PaymentBreakdown;
}

/** 100 点単位へ切り上げる */
function ceil100(value: number): number {
  return Math.ceil(value / 100) * 100;
}

/** Intl 非依存のカンマ区切り数値フォーマット */
function formatPoints(value: number): string {
  const str = String(Math.round(value));
  let result = '';
  for (let i = 0; i < str.length; i += 1) {
    const revIdx = str.length - i;
    if (i > 0 && revIdx % 3 === 0) {
      result += ',';
    }
    result += str[i];
  }
  return result;
}

/** 役満倍率からランクと日本語ラベルを得る */
function getYakumanRank(multiplier: number): { rank: ScoreRank; rankLabel: string } {
  if (multiplier <= 1) {
    return { rank: 'yakuman', rankLabel: '役満' };
  }
  if (multiplier === 2) {
    return { rank: 'double_yakuman', rankLabel: 'ダブル役満' };
  }
  if (multiplier === 3) {
    return { rank: 'triple_yakuman', rankLabel: 'トリプル役満' };
  }
  return { rank: 'multiple_yakuman', rankLabel: `${multiplier}倍役満` };
}

/** 基本点とランクを算出する */
function calculateBasePoints(
  han: number,
  fu: number,
  yakumanMultiplier: number,
  isNaturalYakuman: boolean,
  rule: RuleConfig,
): {
  basePoints: number;
  rank: ScoreRank;
  rankLabel: string;
  isKazoeYakuman: boolean;
  effectiveYakumanMultiplier: number;
} {
  if (isNaturalYakuman) {
    const { rank, rankLabel } = getYakumanRank(yakumanMultiplier);
    return {
      basePoints: 8000 * yakumanMultiplier,
      rank,
      rankLabel,
      isKazoeYakuman: false,
      effectiveYakumanMultiplier: yakumanMultiplier,
    };
  }

  if (han >= 13) {
    if (rule.kazoeYakuman) {
      return {
        basePoints: 8000,
        rank: 'kazoe_yakuman',
        rankLabel: '数え役満',
        isKazoeYakuman: true,
        effectiveYakumanMultiplier: 1,
      };
    }
    return {
      basePoints: 6000,
      rank: 'sanbaiman',
      rankLabel: '三倍満',
      isKazoeYakuman: false,
      effectiveYakumanMultiplier: 0,
    };
  }
  if (han >= 11) {
    return {
      basePoints: 6000,
      rank: 'sanbaiman',
      rankLabel: '三倍満',
      isKazoeYakuman: false,
      effectiveYakumanMultiplier: 0,
    };
  }
  if (han >= 8) {
    return {
      basePoints: 4000,
      rank: 'baiman',
      rankLabel: '倍満',
      isKazoeYakuman: false,
      effectiveYakumanMultiplier: 0,
    };
  }
  if (han >= 6) {
    return {
      basePoints: 3000,
      rank: 'haneman',
      rankLabel: '跳満',
      isKazoeYakuman: false,
      effectiveYakumanMultiplier: 0,
    };
  }
  if (han === 5) {
    return {
      basePoints: 2000,
      rank: 'mangan',
      rankLabel: '満貫',
      isKazoeYakuman: false,
      effectiveYakumanMultiplier: 0,
    };
  }

  // 切り上げ満貫（30符4翻・60符3翻）
  if (rule.kiriageMangan && ((han === 4 && fu === 30) || (han === 3 && fu === 60))) {
    return {
      basePoints: 2000,
      rank: 'mangan',
      rankLabel: '満貫',
      isKazoeYakuman: false,
      effectiveYakumanMultiplier: 0,
    };
  }

  const rawBase = fu * Math.pow(2, han + 2);
  if (rawBase >= 2000) {
    return {
      basePoints: 2000,
      rank: 'mangan',
      rankLabel: '満貫',
      isKazoeYakuman: false,
      effectiveYakumanMultiplier: 0,
    };
  }
  return {
    basePoints: rawBase,
    rank: 'normal',
    rankLabel: `${han}翻${fu}符`,
    isKazoeYakuman: false,
    effectiveYakumanMultiplier: 0,
  };
}

/**
 * 翻・符・役満倍率から基本点・各家支払い・初心者向け申告フレーズを計算する
 */
export function calculatePayments(
  han: number,
  fu: number,
  yakumanMultiplier: number,
  isNaturalYakuman: boolean,
  context: RoundContext,
  rule: RuleConfig,
): PointsCalculationResult {
  const base = calculateBasePoints(han, fu, yakumanMultiplier, isNaturalYakuman, rule);
  const honba = context.honba ?? 0;
  const riichiSticks = context.riichiSticks ?? 0;
  const riichiBonus = riichiSticks * 1000;
  // 四麻の本場は常に 300 点（ツモ各家 100 点×3）、三麻は設定値（300 点または 200 点）を使用
  const ronHonbaUnit = rule.playerCount === 3 ? rule.honbaPoints : 300;

  // ロン和了
  if (context.winType === 'ron') {
    const baseWinPoints = ceil100(base.basePoints * (context.isDealer ? 6 : 4));
    const honbaBonus = honba * ronHonbaUnit;
    const ronPay = baseWinPoints + honbaBonus;
    const totalPoints = ronPay + riichiBonus;
    const declarationText =
      honba > 0
        ? `${formatPoints(baseWinPoints)}（${formatPoints(ronPay)}）`
        : `${formatPoints(baseWinPoints)}`;

    return {
      ...base,
      payment: {
        baseWinPoints,
        honbaBonus,
        riichiBonus,
        totalPoints,
        ronPay,
        declarationText,
      },
    };
  }

  // ツモ和了（すべての支払いを 100 点単位に保つ）
  // - 四麻: 各家 100 点/本場（×3人 = 300 点）
  // - 三麻（本場 200 点、または本場 300 点・ツモ損あり）: 四麻と同じく各家 100 点/本場（×2人 = 200 点）
  // - 三麻（本場 300 点・ツモ損なし）: 北家分を上乗せし 100 点単位へ切り上げて各家 200 点/本場（×2人 = 400 点）
  const tsumoHonbaPerPayer =
    rule.playerCount === 3 && !rule.sanmaTsumoLoss
      ? ceil100(rule.honbaPoints / 2)
      : 100;
  const totalTsumoPayers = rule.playerCount - 1;
  const nonDealerPayerCount =
    rule.playerCount === 4 ? (context.isDealer ? 3 : 2) : context.isDealer ? 2 : 1;
  const honbaBonus = honba * tsumoHonbaPerPayer * totalTsumoPayers;

  if (context.isDealer) {
    // 親ツモ
    const baseEach =
      rule.playerCount === 3 && !rule.sanmaTsumoLoss
        ? ceil100(base.basePoints * 3)
        : ceil100(base.basePoints * 2);
    const nonDealerPay = baseEach + honba * tsumoHonbaPerPayer;
    const baseWinPoints = baseEach * nonDealerPayerCount;
    const totalPoints = baseWinPoints + honbaBonus + riichiBonus;
    const declarationText =
      honba > 0
        ? `${formatPoints(baseEach)}オール（${formatPoints(nonDealerPay)}オール）`
        : `${formatPoints(baseEach)}オール`;

    return {
      ...base,
      payment: {
        baseWinPoints,
        honbaBonus,
        riichiBonus,
        totalPoints,
        nonDealerPay,
        nonDealerPayerCount,
        declarationText,
      },
    };
  }

  // 子ツモ
  let baseDealerPay: number;
  let baseNonDealerPay: number;
  if (rule.playerCount === 3 && !rule.sanmaTsumoLoss) {
    // 三麻ツモ損なし（折半）
    baseDealerPay = ceil100(base.basePoints * 2.5);
    baseNonDealerPay = ceil100(base.basePoints * 1.5);
  } else {
    baseDealerPay = ceil100(base.basePoints * 2);
    baseNonDealerPay = ceil100(base.basePoints);
  }

  const dealerPay = baseDealerPay + honba * tsumoHonbaPerPayer;
  const nonDealerPay = baseNonDealerPay + honba * tsumoHonbaPerPayer;
  const baseWinPoints = baseDealerPay + baseNonDealerPay * nonDealerPayerCount;
  const totalPoints = baseWinPoints + honbaBonus + riichiBonus;
  const declarationText =
    honba > 0
      ? `${formatPoints(baseNonDealerPay)}-${formatPoints(baseDealerPay)}（${formatPoints(nonDealerPay)}-${formatPoints(dealerPay)}）`
      : `${formatPoints(baseNonDealerPay)}-${formatPoints(baseDealerPay)}`;

  return {
    ...base,
    payment: {
      baseWinPoints,
      honbaBonus,
      riichiBonus,
      totalPoints,
      dealerPay,
      nonDealerPay,
      nonDealerPayerCount,
      declarationText,
    },
  };
}
