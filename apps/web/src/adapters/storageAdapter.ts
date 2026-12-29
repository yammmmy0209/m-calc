import { DEFAULT_RULE_CONFIG, type RuleConfig } from '@mahjong/mahjong-core';

const RULE_STORAGE_KEY = 'mahjong_app_rule_config_v1';

/**
 * localStorage から保存済みルール設定を読み込む（ブラウザ固有処理を隔離）
 */
export function loadRuleConfig(): RuleConfig {
  try {
    const raw = window.localStorage.getItem(RULE_STORAGE_KEY);
    if (raw === null) {
      return { ...DEFAULT_RULE_CONFIG };
    }
    const parsed = JSON.parse(raw) as Partial<RuleConfig>;
    return {
      playerCount: parsed.playerCount === 3 ? 3 : 4,
      kiriageMangan:
        typeof parsed.kiriageMangan === 'boolean'
          ? parsed.kiriageMangan
          : DEFAULT_RULE_CONFIG.kiriageMangan,
      redDora:
        typeof parsed.redDora === 'boolean'
          ? parsed.redDora
          : DEFAULT_RULE_CONFIG.redDora,
      kuitan:
        typeof parsed.kuitan === 'boolean'
          ? parsed.kuitan
          : DEFAULT_RULE_CONFIG.kuitan,
      doubleWindPairFu: parsed.doubleWindPairFu === 2 ? 2 : 4,
      openPinfuRonFu: parsed.openPinfuRonFu === 20 ? 20 : 30,
      kazoeYakuman:
        typeof parsed.kazoeYakuman === 'boolean'
          ? parsed.kazoeYakuman
          : DEFAULT_RULE_CONFIG.kazoeYakuman,
      doubleYakuman:
        typeof parsed.doubleYakuman === 'boolean'
          ? parsed.doubleYakuman
          : DEFAULT_RULE_CONFIG.doubleYakuman,
      multipleYakuman:
        typeof parsed.multipleYakuman === 'boolean'
          ? parsed.multipleYakuman
          : DEFAULT_RULE_CONFIG.multipleYakuman,
      sanmaTsumoLoss:
        typeof parsed.sanmaTsumoLoss === 'boolean'
          ? parsed.sanmaTsumoLoss
          : DEFAULT_RULE_CONFIG.sanmaTsumoLoss,
      honbaPoints: parsed.honbaPoints === 200 ? 200 : 300,
    };
  } catch {
    return { ...DEFAULT_RULE_CONFIG };
  }
}

/**
 * ルール設定を localStorage へ永続保存する
 */
export function saveRuleConfig(config: RuleConfig): void {
  try {
    window.localStorage.setItem(RULE_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // プライベートブラウズ等で書き込み不可の場合は安全に無視する
  }
}
