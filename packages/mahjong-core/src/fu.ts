import type { DecomposedMentsu, HandInterpretation } from './decompose.js';
import { getTileName, isDragon, isYaochuu, windToTile } from './tiles.js';
import type { FuDetail, RoundContext, RuleConfig } from './types.js';

/** 符計算の結果 */
export interface FuCalculationResult {
  /** 最終確定符（切り上げ・特例適用後） */
  readonly fu: number;
  /** 切り上げ前の素符 */
  readonly rawFu: number;
  /** 初心者向け詳細表示用の内訳配列（合計が最終 fu と一致） */
  readonly fuDetails: readonly FuDetail[];
}

/** 10 の位へ切り上げる（例: 22 → 30, 30 → 30） */
function ceilToTen(value: number): number {
  return Math.ceil(value / 10) * 10;
}

/** 面子 1 組の符と説明を生成する */
function getMentsuFu(mentsu: DecomposedMentsu): FuDetail | null {
  if (mentsu.kind === 'shuntsu') {
    return null;
  }
  const yaochuu = isYaochuu(mentsu.tile);
  const name = getTileName(mentsu.tile);
  const kindLabel = yaochuu ? '么九牌' : '中張牌';

  if (mentsu.kind === 'minkou') {
    const fu = yaochuu ? 4 : 2;
    return {
      category: 'mentsu',
      label: `明刻（${name}）`,
      fu,
      description: `${kindLabel}の鳴いた刻子（またはロンで完成した刻子）です。`,
    };
  }
  if (mentsu.kind === 'ankou') {
    const fu = yaochuu ? 8 : 4;
    return {
      category: 'mentsu',
      label: `暗刻（${name}）`,
      fu,
      description: `${kindLabel}を鳴かずに3枚揃えた刻子です。`,
    };
  }
  if (mentsu.kind === 'minkan' || mentsu.kind === 'kakan') {
    const fu = yaochuu ? 16 : 8;
    const labelPrefix = mentsu.kind === 'kakan' ? '加槓' : '明槓';
    return {
      category: 'mentsu',
      label: `${labelPrefix}（${name}）`,
      fu,
      description: `${kindLabel}の表向きカンです。`,
    };
  }
  // ankan
  const fu = yaochuu ? 32 : 16;
  return {
    category: 'mentsu',
    label: `暗槓（${name}）`,
    fu,
    description: `${kindLabel}の伏せたカン（暗槓）です。`,
  };
}

/**
 * 符および初心者向け「符の内訳配列」を算出する
 * 特例: 役満(0符) / 七対子(25符固定) / 平和ツモ(20符固定) / 食い平和形ロン(設定により30符 or 20符)
 */
export function calculateFu(
  interpretation: HandInterpretation,
  context: RoundContext,
  rule: RuleConfig,
  hasPinfu: boolean,
  isNaturalYakuman: boolean,
): FuCalculationResult {
  // 役満は符計算なし
  if (isNaturalYakuman) {
    return {
      fu: 0,
      rawFu: 0,
      fuDetails: [
        {
          category: 'yakuman',
          label: '役満（符計算なし）',
          fu: 0,
          description: '役満は固定点数のため符は数えません。',
        },
      ],
    };
  }

  // 七対子は 25 符固定
  if (interpretation.handForm === 'chiitoitsu') {
    return {
      fu: 25,
      rawFu: 25,
      fuDetails: [
        {
          category: 'fixed',
          label: '七対子（固定 25 符）',
          fu: 25,
          description: '七対子は切り上げなしの 25 符固定ルールです。',
        },
      ],
    };
  }

  // 平和ツモは 20 符固定
  if (hasPinfu && context.winType === 'tsumo') {
    return {
      fu: 20,
      rawFu: 20,
      fuDetails: [
        {
          category: 'fixed',
          label: '平和ツモ（固定 20 符）',
          fu: 20,
          description: '平和のツモあがりはツモの 2 符を加えず 20 符固定です。',
        },
      ],
    };
  }

  const details: FuDetail[] = [
    {
      category: 'base',
      label: '副底（基本符）',
      fu: 20,
      description: 'どの手牌にも最初から付く基本の 20 符です。',
    },
  ];
  let rawFu = 20;

  // あがり方
  if (context.winType === 'ron' && interpretation.isMenzen) {
    details.push({
      category: 'win_method',
      label: '門前ロン',
      fu: 10,
      description: '鳴かずにロンであがると 10 符加わります。',
    });
    rawFu += 10;
  } else if (context.winType === 'tsumo') {
    details.push({
      category: 'win_method',
      label: 'ツモ',
      fu: 2,
      description: '自分で牌を引いてあがると 2 符加わります（平和を除く）。',
    });
    rawFu += 2;
  }

  // 待ち形
  if (
    interpretation.waitType === 'kanchan' ||
    interpretation.waitType === 'penchan' ||
    interpretation.waitType === 'tanki'
  ) {
    const waitLabel =
      interpretation.waitType === 'kanchan'
        ? '嵌張待ち'
        : interpretation.waitType === 'penchan'
          ? '辺張待ち'
          : '単騎待ち';
    details.push({
      category: 'wait',
      label: waitLabel,
      fu: 2,
      description: '1 種類だけの形（真ん中・端・ペア待ち）は 2 符加わります。',
    });
    rawFu += 2;
  }

  // 雀頭（役牌・連風牌）
  if (interpretation.pair !== undefined) {
    const pair = interpretation.pair;
    const isRoundWind = pair === windToTile(context.roundWind);
    const isSeatWind = pair === windToTile(context.seatWind);
    if (isDragon(pair)) {
      details.push({
        category: 'pair',
        label: `雀頭（${getTileName(pair)}）`,
        fu: 2,
        description: '白・發・中の雀頭は 2 符加わります。',
      });
      rawFu += 2;
    } else if (isRoundWind && isSeatWind) {
      const fu = rule.doubleWindPairFu;
      details.push({
        category: 'pair',
        label: `雀頭（連風牌 ${getTileName(pair)}）`,
        fu,
        description: `場風と自風が重なった雀頭です（現在のルール: ${fu} 符）。`,
      });
      rawFu += fu;
    } else if (isRoundWind || isSeatWind) {
      const windLabel = isRoundWind ? '場風' : '自風';
      details.push({
        category: 'pair',
        label: `雀頭（${windLabel} ${getTileName(pair)}）`,
        fu: 2,
        description: `${windLabel}の雀頭は 2 符加わります。`,
      });
      rawFu += 2;
    }
  }

  // 面子
  for (const m of interpretation.mentsu) {
    const mentsuFu = getMentsuFu(m);
    if (mentsuFu !== null) {
      details.push(mentsuFu);
      rawFu += mentsuFu.fu;
    }
  }

  // 食い平和形ロン（副露あり・ロン・追加符 0 で素符 20）の特例処理
  if (!interpretation.isMenzen && context.winType === 'ron' && rawFu === 20) {
    if (rule.openPinfuRonFu === 30) {
      details.push({
        category: 'rounding',
        label: '食い平和形ロン（切り上げ 30 符）',
        fu: 10,
        description: '鳴きありで素符 20 符のロンは最低 30 符に引き上げます。',
      });
      return { fu: 30, rawFu: 20, fuDetails: details };
    }
    return { fu: 20, rawFu: 20, fuDetails: details };
  }

  // 1 の位を切り上げ
  const roundedFu = ceilToTen(rawFu);
  const diff = roundedFu - rawFu;
  if (diff > 0) {
    details.push({
      category: 'rounding',
      label: `切り上げ（${rawFu} → ${roundedFu} 符）`,
      fu: diff,
      description: '合計の符は 10 の位へ切り上げます。',
    });
  }

  return {
    fu: roundedFu,
    rawFu,
    fuDetails: details,
  };
}
