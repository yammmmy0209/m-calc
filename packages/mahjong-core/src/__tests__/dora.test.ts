import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RULE_CONFIG,
  calculateDora,
  getDoraTileFromIndicator,
  type HandInput,
  type RoundContext,
} from '../index.js';

const baseContext: RoundContext = {
  isDealer: false,
  winType: 'ron',
  roundWind: 'east',
  seatWind: 'south',
  riichi: 'none',
};

describe('ドラ表示牌変換とカウント', () => {
  it('四麻の通常・折り返し変換が正しい', () => {
    expect(getDoraTileFromIndicator('1m', 4)).toBe('2m');
    expect(getDoraTileFromIndicator('9m', 4)).toBe('1m');
    expect(getDoraTileFromIndicator('9p', 4)).toBe('1p');
    expect(getDoraTileFromIndicator('9s', 4)).toBe('1s');
    // 赤ドラ表示牌は 5 として扱い 6 を返す
    expect(getDoraTileFromIndicator('0m', 4)).toBe('6m');
    expect(getDoraTileFromIndicator('0p', 4)).toBe('6p');
    expect(getDoraTileFromIndicator('0s', 4)).toBe('6s');
    // 風牌: 東→南→西→北→東
    expect(getDoraTileFromIndicator('1z', 4)).toBe('2z');
    expect(getDoraTileFromIndicator('4z', 4)).toBe('1z');
    // 三元牌: 白→發→中→白
    expect(getDoraTileFromIndicator('5z', 4)).toBe('6z');
    expect(getDoraTileFromIndicator('6z', 4)).toBe('7z');
    expect(getDoraTileFromIndicator('7z', 4)).toBe('5z');
  });

  it('三麻では萬子 1m→9m、9m→1m に折り返す', () => {
    expect(getDoraTileFromIndicator('1m', 3)).toBe('9m');
    expect(getDoraTileFromIndicator('9m', 3)).toBe('1m');
    expect(getDoraTileFromIndicator('1p', 3)).toBe('2p');
    expect(getDoraTileFromIndicator('4z', 3)).toBe('1z');
    expect(getDoraTileFromIndicator('7z', 3)).toBe('5z');
  });

  it('赤ドラ ON/OFF を正しく反映する', () => {
    const hand: HandInput = {
      closedTiles: ['2m', '3m', '4m', '0p', '6p', '7p', '3s', '4s', '0s', '2p', '3p', '8s', '8s'],
      melds: [],
      winTile: '4p',
      doraIndicators: ['4p'], // ドラは 5p（赤5p もカウント）
    };

    const on = calculateDora(hand, baseContext, { ...DEFAULT_RULE_CONFIG, redDora: true });
    expect(on.omoteCount).toBe(1);
    expect(on.redCount).toBe(2);
    expect(on.totalDora).toBe(3);

    const off = calculateDora(hand, baseContext, { ...DEFAULT_RULE_CONFIG, redDora: false });
    expect(off.omoteCount).toBe(1);
    expect(off.redCount).toBe(0);
    expect(off.totalDora).toBe(1);
  });

  it('裏ドラはリーチまたはダブルリーチ時のみ反映される', () => {
    const hand: HandInput = {
      closedTiles: ['1m', '2m', '3m', '4p', '5p', '6p', '7s', '8s', '9s', '2p', '2p', '3p', '4p'],
      melds: [],
      winTile: '5p',
      doraIndicators: ['9m'], // 1m × 1
      uraDoraIndicators: ['1p'], // 2p × 2
    };

    const noRiichi = calculateDora(hand, { ...baseContext, riichi: 'none' }, DEFAULT_RULE_CONFIG);
    expect(noRiichi.omoteCount).toBe(1);
    expect(noRiichi.uraCount).toBe(0);
    expect(noRiichi.totalDora).toBe(1);

    const riichi = calculateDora(hand, { ...baseContext, riichi: 'riichi' }, DEFAULT_RULE_CONFIG);
    expect(riichi.omoteCount).toBe(1);
    expect(riichi.uraCount).toBe(2);
    expect(riichi.totalDora).toBe(3);

    const daburi = calculateDora(
      hand,
      { ...baseContext, riichi: 'double_riichi' },
      DEFAULT_RULE_CONFIG,
    );
    expect(daburi.uraCount).toBe(2);
  });

  it('三麻の抜きドラ北は枚数加算＋北ドラ表示時に重複カウントされる', () => {
    const hand: HandInput = {
      closedTiles: ['1m', '1m', '1m', '2p', '3p', '4p', '5p', '6p', '7p', '2s', '3s', '4s', '9s'],
      melds: [],
      winTile: '9s',
      doraIndicators: ['3z'], // 西表示 → 北（4z）がドラ
      kitaCount: 2,
    };

    const summary = calculateDora(hand, baseContext, {
      ...DEFAULT_RULE_CONFIG,
      playerCount: 3,
    });
    expect(summary.kitaCount).toBe(2);
    expect(summary.omoteCount).toBe(2);
    expect(summary.totalDora).toBe(4);
  });
});
