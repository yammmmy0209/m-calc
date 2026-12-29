import { describe, expect, it } from 'vitest';
import { calculateScore, type HandInput, type RoundContext } from '../index.js';

describe('高点法・切り上げ満貫・四麻/三麻配分', () => {
  it('高点法で七対子(2翻25符)より二盃口(3翻40符)を選択する', () => {
    const hand: HandInput = {
      closedTiles: ['2m', '2m', '3m', '3m', '4m', '4m', '6p', '6p', '7p', '7p', '8p', '8p', '5s'],
      melds: [],
      winTile: '5s',
    };
    const res = calculateScore(hand, {
      isDealer: false,
      winType: 'ron',
      roundWind: 'east',
      seatWind: 'south',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.result.handForm).toBe('standard');
    expect(res.result.yaku.some((y) => y.id === 'ryanpeikou')).toBe(true);
    expect(res.result.han).toBe(4); // 二盃口(3) + 断么九(1)
    expect(res.result.fu).toBe(40);
    expect(res.result.payment.baseWinPoints).toBe(8000);
  });

  it('高点法の同点時は翻数が多い解釈を優先する（4翻40符8000点 vs 5翻30符8000点）', () => {
    // 23344m 234p 345s 555s + 2m ロン + リーチ + ドラ1（2p）
    // 解釈A（嵌張）: リーチ + 断么九 + 一盃口 + ドラ1 = 4翻 40符 = 8,000点
    // 解釈B（両面・平和）: リーチ + 断么九 + 一盃口 + 平和 + ドラ1 = 5翻 30符 = 8,000点
    const hand: HandInput = {
      closedTiles: ['2m', '3m', '3m', '4m', '4m', '2p', '3p', '4p', '3s', '4s', '5s', '5s', '5s'],
      melds: [],
      winTile: '2m',
      doraIndicators: ['1p'], // 2p × 1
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
    // 解釈B (5翻30符=8000点) が 解釈A (4翻40符=8000点) より翻数優先で選ばれる
    expect(res.result.han).toBe(5);
    expect(res.result.fu).toBe(30);
    expect(res.result.yaku.some((y) => y.id === 'pinfu')).toBe(true);
    expect(res.result.payment.baseWinPoints).toBe(8000);
  });

  it('切り上げ満貫 ON/OFF（30符4翻・60符3翻）', () => {
    // 30符4翻: リーチ(1) + 平和(1) + 断么九(1) + 赤ドラ(1)
    const hand4h30f: HandInput = {
      closedTiles: ['2m', '3m', '4m', '3p', '4p', '0p', '4s', '5s', '6s', '2s', '3s', '8m', '8m'],
      melds: [],
      winTile: '4s',
    };
    const ctx: RoundContext = {
      isDealer: false,
      winType: 'ron',
      roundWind: 'east',
      seatWind: 'south',
      riichi: 'riichi',
    };

    const off4 = calculateScore(hand4h30f, ctx, { kiriageMangan: false });
    expect(off4.ok).toBe(true);
    if (off4.ok) {
      expect(off4.result.han).toBe(4);
      expect(off4.result.fu).toBe(30);
      expect(off4.result.rank).toBe('normal');
      expect(off4.result.payment.baseWinPoints).toBe(7700);
    }

    const on4 = calculateScore(hand4h30f, ctx, { kiriageMangan: true });
    expect(on4.ok).toBe(true);
    if (on4.ok) {
      expect(on4.result.han).toBe(4);
      expect(on4.result.fu).toBe(30);
      expect(on4.result.rank).toBe('mangan');
      expect(on4.result.payment.baseWinPoints).toBe(8000);
    }
  });

  it('四麻の親/子 × ツモ/ロン × 本場・供託が正しい', () => {
    // 親ロン 満貫 + 2本場 + 供託1本
    const manganHand: HandInput = {
      closedTiles: ['2m', '3m', '4m', '3p', '4p', '5p', '4s', '5s', '6s', '2s', '3s', '8m', '8m'],
      melds: [],
      winTile: '4s',
      doraIndicators: ['1m'], // 2m × 1
    };
    const dealerRon = calculateScore(manganHand, {
      isDealer: true,
      winType: 'ron',
      roundWind: 'east',
      seatWind: 'east',
      riichi: 'riichi',
      ippatsu: true,
      honba: 2,
      riichiSticks: 1,
    });
    expect(dealerRon.ok).toBe(true);
    if (dealerRon.ok) {
      expect(dealerRon.result.payment.baseWinPoints).toBe(12000);
      expect(dealerRon.result.payment.honbaBonus).toBe(600);
      expect(dealerRon.result.payment.riichiBonus).toBe(1000);
      expect(dealerRon.result.payment.ronPay).toBe(12600);
      expect(dealerRon.result.payment.totalPoints).toBe(13600);
      expect(dealerRon.result.payment.declarationText).toBe('12,000（12,600）');
    }

    // 親ツモ 満貫 + 1本場
    const dealerTsumo = calculateScore(manganHand, {
      isDealer: true,
      winType: 'tsumo',
      roundWind: 'east',
      seatWind: 'east',
      riichi: 'riichi',
      honba: 1,
    });
    expect(dealerTsumo.ok).toBe(true);
    if (dealerTsumo.ok) {
      expect(dealerTsumo.result.payment.baseWinPoints).toBe(12000);
      expect(dealerTsumo.result.payment.nonDealerPay).toBe(4100);
      expect(dealerTsumo.result.payment.nonDealerPayerCount).toBe(3);
      expect(dealerTsumo.result.payment.totalPoints).toBe(12300);
      expect(dealerTsumo.result.payment.declarationText).toBe('4,000オール（4,100オール）');
    }

    // 子ツモ 30符1翻（門前清自摸和のみ・嵌張待ち）: 0本場 / 1本場
    const child30f1hHand: HandInput = {
      closedTiles: ['1m', '3m', '2p', '3p', '4p', '5s', '6s', '7s', '7p', '8p', '9p', '9s', '9s'],
      melds: [],
      winTile: '2m',
    };
    const childTsumo0 = calculateScore(child30f1hHand, {
      isDealer: false,
      winType: 'tsumo',
      roundWind: 'east',
      seatWind: 'south',
      honba: 0,
    });
    expect(childTsumo0.ok).toBe(true);
    if (childTsumo0.ok) {
      expect(childTsumo0.result.han).toBe(1);
      expect(childTsumo0.result.fu).toBe(30);
      expect(childTsumo0.result.payment.declarationText).toBe('300-500');
    }

    const childTsumo1 = calculateScore(child30f1hHand, {
      isDealer: false,
      winType: 'tsumo',
      roundWind: 'east',
      seatWind: 'south',
      honba: 1,
    });
    expect(childTsumo1.ok).toBe(true);
    if (childTsumo1.ok) {
      expect(childTsumo1.result.han).toBe(1);
      expect(childTsumo1.result.fu).toBe(30);
      expect(childTsumo1.result.payment.declarationText).toBe('300-500（400-600）');
    }

    // 子ロン 0本場（4翻30符 7,700点、本場なしはカッコなし）
    const childRon0 = calculateScore(manganHand, {
      isDealer: false,
      winType: 'ron',
      roundWind: 'east',
      seatWind: 'south',
      riichi: 'riichi',
      honba: 0,
    });
    expect(childRon0.ok).toBe(true);
    if (childRon0.ok) {
      expect(childRon0.result.payment.declarationText).toBe('7,700');
    }
  });

  it('三麻のツモ損あり vs ツモ損なし（折半）と本場 200 点が正しい', () => {
    // 満貫（5翻: リーチ(1) + 平和(1) + ツモ(1) + 北抜き(2)）
    const sanmaHand: HandInput = {
      closedTiles: ['1p', '2p', '3p', '4p', '5p', '6p', '2s', '3s', '4s', '6s', '7s', '9p', '9p'],
      melds: [],
      winTile: '8s',
      kitaCount: 2,
    };

    // 子ツモ・ツモ損あり（本場 300）
    const childLoss = calculateScore(
      sanmaHand,
      {
        isDealer: false,
        winType: 'tsumo',
        roundWind: 'east',
        seatWind: 'south',
        riichi: 'riichi',
        honba: 1,
      },
      { playerCount: 3, sanmaTsumoLoss: true, honbaPoints: 300 },
    );
    expect(childLoss.ok).toBe(true);
    if (childLoss.ok) {
      expect(childLoss.result.payment.dealerPay).toBe(4150);
      expect(childLoss.result.payment.nonDealerPay).toBe(2150);
      expect(childLoss.result.payment.baseWinPoints).toBe(6000);
      expect(childLoss.result.payment.honbaBonus).toBe(300);
      expect(childLoss.result.payment.totalPoints).toBe(6300);
    }

    // 子ツモ・ツモ損なし折半（本場 200）
    const childSplit = calculateScore(
      sanmaHand,
      {
        isDealer: false,
        winType: 'tsumo',
        roundWind: 'east',
        seatWind: 'south',
        riichi: 'riichi',
        honba: 1,
      },
      { playerCount: 3, sanmaTsumoLoss: false, honbaPoints: 200 },
    );
    expect(childSplit.ok).toBe(true);
    if (childSplit.ok) {
      // 満貫基本点 2000: 親 5000 + 100 = 5100, 子 3000 + 100 = 3100
      expect(childSplit.result.payment.dealerPay).toBe(5100);
      expect(childSplit.result.payment.nonDealerPay).toBe(3100);
      expect(childSplit.result.payment.baseWinPoints).toBe(8000);
      expect(childSplit.result.payment.honbaBonus).toBe(200);
      expect(childSplit.result.payment.totalPoints).toBe(8200);
    }

    // 親ツモ・ツモ損なし折半（基本点2000 × 3 = 6000 オール）
    const dealerSplit = calculateScore(
      sanmaHand,
      {
        isDealer: true,
        winType: 'tsumo',
        roundWind: 'east',
        seatWind: 'east',
        riichi: 'riichi',
      },
      { playerCount: 3, sanmaTsumoLoss: false },
    );
    expect(dealerSplit.ok).toBe(true);
    if (dealerSplit.ok) {
      expect(dealerSplit.result.payment.nonDealerPay).toBe(6000);
      expect(dealerSplit.result.payment.nonDealerPayerCount).toBe(2);
      expect(dealerSplit.result.payment.baseWinPoints).toBe(12000);
      expect(dealerSplit.result.payment.declarationText).toBe('6,000オール');
    }
  });
});
