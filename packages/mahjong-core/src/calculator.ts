import { decomposeHand } from './decompose.js';
import { calculateDora } from './dora.js';
import { calculateFu } from './fu.js';
import { calculatePayments } from './points.js';
import {
  DEFAULT_RULE_CONFIG,
  type HandInput,
  type RoundContext,
  type RuleConfig,
  type ScoreCalculationOutcome,
  type ScoreResult,
  type YakuDetail,
} from './types.js';
import { validateScoreInput } from './validator.js';
import { evaluateYaku } from './yaku.js';

/** ドラを初心者向け解説付きの YakuDetail 配列へ変換する（表示用ではなく合算確認にも利用） */
function buildDoraYakuDetails(
  omoteCount: number,
  uraCount: number,
  redCount: number,
  kitaCount: number,
): YakuDetail[] {
  const details: YakuDetail[] = [];
  if (omoteCount > 0) {
    details.push({
      id: 'dora',
      name: 'ドラ',
      reading: 'どら',
      han: omoteCount,
      description: 'ドラ表示牌の次の牌が持つボーナス翻数です（ドラだけではあがれません）。',
      isYakuman: false,
    });
  }
  if (uraCount > 0) {
    details.push({
      id: 'uradora',
      name: '裏ドラ',
      reading: 'うらどら',
      han: uraCount,
      description: '立直してあがった時だけ加算される裏ドラのボーナス翻数です。',
      isYakuman: false,
    });
  }
  if (redCount > 0) {
    details.push({
      id: 'akadora',
      name: '赤ドラ',
      reading: 'あかどら',
      han: redCount,
      description: '赤い 5 の牌が持つボーナス翻数です。',
      isYakuman: false,
    });
  }
  if (kitaCount > 0) {
    details.push({
      id: 'kitadora',
      name: '抜きドラ（北）',
      reading: 'ぬきどら',
      han: kitaCount,
      description: '三人打ちで抜いた北の枚数分のボーナス翻数です。',
      isYakuman: false,
    });
  }
  return details;
}

/** 高点法で 2 つの ScoreResult を比較する（a が b より優れていれば true） */
function isBetterResult(candidate: ScoreResult, current: ScoreResult): boolean {
  if (candidate.payment.baseWinPoints !== current.payment.baseWinPoints) {
    return candidate.payment.baseWinPoints > current.payment.baseWinPoints;
  }
  if (candidate.han !== current.han) {
    return candidate.han > current.han;
  }
  return candidate.fu > current.fu;
}

/**
 * 麻雀の手牌・場況・ルールから点数を計算する
 * - バリデーション（同種 5 枚以上・三麻禁止牌・場況矛盾など）
 * - 面子分解（通常形・七対子・国士無双）
 * - 高点法（合計点最大 → 同点時翻数優先 → 同点時符優先）
 */
export function calculateScore(
  hand: HandInput,
  context: RoundContext,
  ruleOverrides?: Partial<RuleConfig>,
): ScoreCalculationOutcome {
  const rule: RuleConfig = {
    ...DEFAULT_RULE_CONFIG,
    ...ruleOverrides,
  };

  const validationError = validateScoreInput(hand, context, rule);
  if (validationError !== null) {
    return { ok: false, error: validationError };
  }

  const interpretations = decomposeHand(hand, context.winType);
  if (interpretations.length === 0) {
    return {
      ok: false,
      error: {
        code: 'NOT_WINNING_HAND',
        message: '和了形（4面子1雀頭・七対子・国士無双）になっていません。',
      },
    };
  }

  const dora = calculateDora(hand, context, rule);
  const doraDetails = buildDoraYakuDetails(
    dora.omoteCount,
    dora.uraCount,
    dora.redCount,
    dora.kitaCount,
  );

  let bestResult: ScoreResult | null = null;

  for (const interpretation of interpretations) {
    const yakuEval = evaluateYaku(interpretation, hand, context, rule);
    if (yakuEval.yaku.length === 0) {
      // ドラのみでは和了不可
      continue;
    }

    const yakuHan = yakuEval.yaku.reduce((sum, y) => sum + y.han, 0);
    const totalHan = yakuEval.isYakuman ? yakuHan : yakuHan + dora.totalDora;
    const allYaku = yakuEval.isYakuman ? yakuEval.yaku : [...yakuEval.yaku, ...doraDetails];

    const fuResult = calculateFu(
      interpretation,
      context,
      rule,
      yakuEval.hasPinfu,
      yakuEval.isYakuman,
    );

    const pointsResult = calculatePayments(
      totalHan,
      fuResult.fu,
      yakuEval.yakumanMultiplier,
      yakuEval.isYakuman,
      context,
      rule,
    );

    const result: ScoreResult = {
      isValid: true,
      handForm: interpretation.handForm,
      waitType: interpretation.waitType,
      isMenzen: interpretation.isMenzen,
      han: totalHan,
      fu: fuResult.fu,
      rawFu: fuResult.rawFu,
      basePoints: pointsResult.basePoints,
      rank: pointsResult.rank,
      rankLabel: pointsResult.rankLabel,
      isYakuman: yakuEval.isYakuman || pointsResult.isKazoeYakuman,
      isKazoeYakuman: pointsResult.isKazoeYakuman,
      yakumanMultiplier: pointsResult.effectiveYakumanMultiplier,
      yaku: allYaku,
      dora,
      fuDetails: fuResult.fuDetails,
      payment: pointsResult.payment,
    };

    if (bestResult === null || isBetterResult(result, bestResult)) {
      bestResult = result;
    }
  }

  if (bestResult === null) {
    return {
      ok: false,
      error: {
        code: 'NO_YAKU',
        message: '役が成立していません（ドラだけではあがれません）。',
      },
    };
  }

  return { ok: true, result: bestResult };
}
