import { describe, expect, it } from 'vitest';
import { calculateScore, type HandInput, type RoundContext } from '../index.js';

const sumFuDetails = (details: readonly { fu: number }[]): number =>
  details.reduce((sum, item) => sum + item.fu, 0);

describe('符計算と初心者向け内訳配列', () => {
  it('平和ツモは 20 符固定になる', () => {
    const hand: HandInput = {
      closedTiles: ['2m', '3m', '4m', '3p', '4p', '5p', '4s', '5s', '6s', '2s', '3s', '8m', '8m'],
      melds: [],
      winTile: '4s',
    };
    const res = calculateScore(hand, {
      isDealer: false,
      winType: 'tsumo',
      roundWind: 'east',
      seatWind: 'south',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.result.fu).toBe(20);
    expect(res.result.han).toBe(3); // 平和 + ツモ + 断么九
    expect(sumFuDetails(res.result.fuDetails)).toBe(20);
    expect(res.result.payment.dealerPay).toBe(1300);
    expect(res.result.payment.nonDealerPay).toBe(700);
  });

  it('七対子は 25 符固定になる', () => {
    const hand: HandInput = {
      closedTiles: ['1m', '1m', '3m', '3m', '5p', '5p', '7p', '7p', '2s', '2s', '9s', '9s', '1z'],
      melds: [],
      winTile: '1z',
    };
    const res = calculateScore(hand, {
      isDealer: false,
      winType: 'ron',
      roundWind: 'east',
      seatWind: 'south',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.result.handForm).toBe('chiitoitsu');
    expect(res.result.fu).toBe(25);
    expect(res.result.han).toBe(2);
    expect(sumFuDetails(res.result.fuDetails)).toBe(25);
    expect(res.result.payment.baseWinPoints).toBe(1600);
  });

  it('食い平和形ロンはルール設定に応じて 30 符 / 20 符に切り替わる', () => {
    const hand: HandInput = {
      closedTiles: ['3p', '4p', '5p', '4s', '5s', '6s', '2s', '3s', '8m', '8m'],
      melds: [{ type: 'chi', tiles: ['2m', '3m', '4m'] }],
      winTile: '4s',
    };
    const ctx: RoundContext = {
      isDealer: false,
      winType: 'ron',
      roundWind: 'east',
      seatWind: 'south',
    };

    const res30 = calculateScore(hand, ctx, { openPinfuRonFu: 30 });
    expect(res30.ok).toBe(true);
    if (res30.ok) {
      expect(res30.result.fu).toBe(30);
      expect(sumFuDetails(res30.result.fuDetails)).toBe(30);
      expect(res30.result.payment.baseWinPoints).toBe(1000);
    }

    const res20 = calculateScore(hand, ctx, { openPinfuRonFu: 20 });
    expect(res20.ok).toBe(true);
    if (res20.ok) {
      expect(res20.result.fu).toBe(20);
      expect(sumFuDetails(res20.result.fuDetails)).toBe(20);
      expect(res20.result.payment.baseWinPoints).toBe(700);
    }
  });

  it('連風牌雀頭（東場東家の東）は 4 符 / 2 符に切替できる', () => {
    // 門前ロン: 基本20 + 門前ロン10 + 連風牌雀頭(4 or 2) → 40符 or 40符（34→40, 32→40）
    // 差分を明確にするため、副露あり（食いタンなし、役牌ポンなし）でリーチ不可 → ツモで検証
    // ツモ: 基本20 + ツモ2 + 嵌張2 + 暗刻(5m:4) + 連風牌雀頭(東:4 or 2) = 32→40 / 30→30
    const hand: HandInput = {
      closedTiles: ['5m', '5m', '5m', '2p', '3p', '4p', '6s', '8s', '3s', '4s', '5s', '1z', '1z'],
      melds: [],
      winTile: '7s',
    };
    const ctx: RoundContext = {
      isDealer: true,
      winType: 'tsumo',
      roundWind: 'east',
      seatWind: 'east',
    };

    const res4 = calculateScore(hand, ctx, { doubleWindPairFu: 4 });
    expect(res4.ok).toBe(true);
    if (res4.ok) {
      expect(res4.result.rawFu).toBe(32);
      expect(res4.result.fu).toBe(40);
      expect(sumFuDetails(res4.result.fuDetails)).toBe(40);
    }

    const res2 = calculateScore(hand, ctx, { doubleWindPairFu: 2 });
    expect(res2.ok).toBe(true);
    if (res2.ok) {
      expect(res2.result.rawFu).toBe(30);
      expect(res2.result.fu).toBe(30);
      expect(sumFuDetails(res2.result.fuDetails)).toBe(30);
    }
  });

  it('暗槓と明槓・加槓の符を厳密に区別する（中張 16/8・么九 32/16）', () => {
    const ctx: RoundContext = {
      isDealer: false,
      winType: 'ron',
      roundWind: 'east',
      seatWind: 'south',
    };

    // 暗槓 1m(32) + 明槓 5p(8) + 門前でないため副底20 + 役牌白(明刻4) = 64 → 70符
    const hand1: HandInput = {
      closedTiles: ['8m', '8m', '6p', '7p'],
      melds: [
        { type: 'ankan', tiles: ['1m', '1m', '1m', '1m'] },
        { type: 'minkan', tiles: ['5p', '5p', '5p', '5p'] },
        { type: 'pon', tiles: ['5z', '5z', '5z'] },
      ],
      winTile: '8p',
    };
    const res1 = calculateScore(hand1, ctx);
    expect(res1.ok).toBe(true);
    if (res1.ok) {
      expect(res1.result.rawFu).toBe(64);
      expect(res1.result.fu).toBe(70);
      expect(sumFuDetails(res1.result.fuDetails)).toBe(70);
    }

    // 暗槓 5m(16) + 加槓 9s(16) + 明刻白(4) + 副底20 = 56 → 60符
    const hand2: HandInput = {
      closedTiles: ['8m', '8m', '6p', '7p'],
      melds: [
        { type: 'ankan', tiles: ['5m', '5m', '5m', '5m'] },
        { type: 'kakan', tiles: ['9s', '9s', '9s', '9s'] },
        { type: 'pon', tiles: ['5z', '5z', '5z'] },
      ],
      winTile: '8p',
    };
    const res2 = calculateScore(hand2, ctx);
    expect(res2.ok).toBe(true);
    if (res2.ok) {
      expect(res2.result.rawFu).toBe(56);
      expect(res2.result.fu).toBe(60);
      expect(sumFuDetails(res2.result.fuDetails)).toBe(60);
    }
  });

  it('シャンポンロンは該当刻子を明刻扱いにして符計算する', () => {
    // リーチ・シャンポンロン（2m ロン → 2mは明刻2符、3pは暗刻4符）
    // 20 + 門前ロン10 + 暗刻4 + 明刻2 = 36 → 40符
    const hand: HandInput = {
      closedTiles: ['2m', '2m', '3p', '3p', '3p', '4s', '5s', '6s', '7m', '8m', '9m', '8s', '8s'],
      melds: [],
      winTile: '2m',
    };
    const res = calculateScore(hand, {
      isDealer: false,
      winType: 'ron',
      roundWind: 'east',
      seatWind: 'south',
      riichi: 'riichi',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.result.waitType).toBe('shanpon');
    expect(res.result.rawFu).toBe(36);
    expect(res.result.fu).toBe(40);
    expect(sumFuDetails(res.result.fuDetails)).toBe(40);
  });
});
