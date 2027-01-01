import { describe, expect, it } from 'vitest';
import {
  calculateScore,
  type HandInput,
  type RoundContext,
} from '../index.js';

const childRon: RoundContext = {
  isDealer: false,
  winType: 'ron',
  roundWind: 'east',
  seatWind: 'south',
  riichi: 'none',
};

describe('入力バリデーション', () => {
  it('同種 5 枚以上（通常・赤込み・副露込み・三麻北抜き込み）を拒否する', () => {
    // 通常牌 5 枚
    const res1 = calculateScore(
      {
        closedTiles: ['1m', '1m', '1m', '1m', '1m', '2p', '3p', '4p', '5s', '6s', '7s', '2s', '2s'],
        melds: [],
        winTile: '2s',
      },
      childRon,
    );
    expect(res1.ok).toBe(false);
    if (!res1.ok) expect(res1.error.code).toBe('TILE_COUNT_EXCEEDED');

    // 赤 5m 込みで 5 枚
    const res2 = calculateScore(
      {
        closedTiles: ['5m', '5m', '5m', '5m', '0m', '2p', '3p', '4p', '5s', '6s', '7s', '2s', '2s'],
        melds: [],
        winTile: '2s',
      },
      childRon,
    );
    expect(res2.ok).toBe(false);
    if (!res2.ok) expect(res2.error.code).toBe('TILE_COUNT_EXCEEDED');

    // 副露込みで 5 枚
    const res3 = calculateScore(
      {
        closedTiles: ['5z', '5z', '2p', '3p', '4p', '5s', '6s', '7s', '2s', '2s'],
        melds: [{ type: 'pon', tiles: ['5z', '5z', '5z'] }],
        winTile: '2s',
      },
      childRon,
    );
    expect(res3.ok).toBe(false);
    if (!res3.ok) expect(res3.error.code).toBe('TILE_COUNT_EXCEEDED');

    // 三麻で手牌の北 + kitaCount が 5 枚以上
    const res4 = calculateScore(
      {
        closedTiles: ['4z', '4z', '4z', '1p', '2p', '3p', '4p', '5p', '6p', '7s', '8s', '9s', '1m'],
        melds: [],
        winTile: '1m',
        kitaCount: 2,
      },
      childRon,
      { playerCount: 3 },
    );
    expect(res4.ok).toBe(false);
    if (!res4.ok) expect(res4.error.code).toBe('TILE_COUNT_EXCEEDED');

    // 手牌 4 枚（暗槓）＋ ドラ表示牌で同種 5 枚
    const res5 = calculateScore(
      {
        closedTiles: ['2m', '3m', '4m', '3p', '4p', '5p', '6s', '7s', '9p', '9p'],
        melds: [{ type: 'ankan', tiles: ['1z', '1z', '1z', '1z'] }],
        winTile: '8s',
        doraIndicators: ['1z'],
      },
      childRon,
    );
    expect(res5.ok).toBe(false);
    if (!res5.ok) expect(res5.error.code).toBe('TILE_COUNT_EXCEEDED');
  });

  it('三麻で禁止牌（2m〜8m, 0m）とチーを拒否する', () => {
    const forbiddenTiles = ['2m', '3m', '4m', '5m', '6m', '7m', '8m', '0m'] as const;
    for (const tile of forbiddenTiles) {
      const res = calculateScore(
        {
          closedTiles: [tile, '1p', '2p', '3p', '4p', '5p', '6p', '7s', '8s', '9s', '1m', '1m', '1m'],
          melds: [],
          winTile: '1m',
        },
        childRon,
        { playerCount: 3 },
      );
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('FORBIDDEN_SANMA_TILE');
    }

    const chiRes = calculateScore(
      {
        closedTiles: ['4p', '5p', '6p', '7s', '8s', '9s', '1m', '1m', '1m', '9p'],
        melds: [{ type: 'chi', tiles: ['1p', '2p', '3p'] }],
        winTile: '9p',
      },
      childRon,
      { playerCount: 3 },
    );
    expect(chiRes.ok).toBe(false);
    if (!chiRes.ok) expect(chiRes.error.code).toBe('INVALID_MELD');
  });

  it('手牌枚数不正・不正な副露を拒否する', () => {
    const shortRes = calculateScore(
      {
        closedTiles: ['1m', '2m', '3m', '4p', '5p', '6p'],
        melds: [],
        winTile: '7p',
      },
      childRon,
    );
    expect(shortRes.ok).toBe(false);
    if (!shortRes.ok) expect(shortRes.error.code).toBe('INVALID_HAND_TILE_COUNT');

    const badPon = calculateScore(
      {
        closedTiles: ['1m', '2m', '3m', '4p', '5p', '6p', '7s', '8s', '9s', '1z'],
        melds: [{ type: 'pon', tiles: ['1p', '1p', '2p'] }],
        winTile: '1z',
      },
      childRon,
    );
    expect(badPon.ok).toBe(false);
    if (!badPon.ok) expect(badPon.error.code).toBe('INVALID_MELD');
  });

  it('和了形不成立および役なし（ドラのみ）を検出する', () => {
    const notWin: HandInput = {
      closedTiles: ['1m', '2m', '4m', '5p', '6p', '8p', '1s', '3s', '5s', '7s', '9s', '1z', '2z'],
      melds: [],
      winTile: '3z',
    };
    const res1 = calculateScore(notWin, childRon);
    expect(res1.ok).toBe(false);
    if (!res1.ok) expect(res1.error.code).toBe('NOT_WINNING_HAND');

    // 形は整っているが鳴きあり＋役牌なし＋1,9入り＋嵌張待ち＋ドラ3のみ
    const noYaku: HandInput = {
      closedTiles: ['2m', '3m', '4m', '5p', '6p', '7p', '9s', '9s', '1p', '3p'],
      melds: [{ type: 'chi', tiles: ['7m', '8m', '9m'] }],
      winTile: '2p',
      doraIndicators: ['8s'], // 9s × 2
    };
    const res2 = calculateScore(noYaku, childRon);
    expect(res2.ok).toBe(false);
    if (!res2.ok) expect(res2.error.code).toBe('NO_YAKU');

    // 三麻で赤ドラ＋抜きドラ（北）＋表ドラが計 6 翻あっても役が 1 つもなければ NO_YAKU
    const sanmaDoraOnly: HandInput = {
      closedTiles: ['1p', '2p', '3p', '4p', '0p', '6p', '9s', '9s', '1s', '3s'],
      melds: [{ type: 'pon', tiles: ['9m', '9m', '9m'] }],
      winTile: '2s',
      doraIndicators: ['1m'], // 三麻 1m 表示 → 9m ドラ × 3
      kitaCount: 2,
    };
    const res3 = calculateScore(sanmaDoraOnly, childRon, { playerCount: 3 });
    expect(res3.ok).toBe(false);
    if (!res3.ok) expect(res3.error.code).toBe('NO_YAKU');
  });

  it('場況コンテキストの矛盾を拒否する', () => {
    const validHand: HandInput = {
      closedTiles: ['2m', '3m', '4m', '3p', '4p', '5p', '4s', '5s', '6s', '7s', '8s', '9m', '9m'],
      melds: [],
      winTile: '9s',
    };

    // 親なのに自風が南
    const dealerWrongWind = calculateScore(validHand, {
      ...childRon,
      isDealer: true,
      seatWind: 'south',
    });
    expect(dealerWrongWind.ok).toBe(false);
    if (!dealerWrongWind.ok) expect(dealerWrongWind.error.code).toBe('INVALID_CONTEXT');

    // 副露ありリーチ
    const openRiichi = calculateScore(
      {
        closedTiles: ['3p', '4p', '5p', '4s', '5s', '6s', '7s', '8s', '9m', '9m'],
        melds: [{ type: 'chi', tiles: ['2m', '3m', '4m'] }],
        winTile: '9s',
      },
      { ...childRon, riichi: 'riichi' },
    );
    expect(openRiichi.ok).toBe(false);
    if (!openRiichi.ok) expect(openRiichi.error.code).toBe('INVALID_CONTEXT');

    // リーチなし一発
    const ippatsuNoRiichi = calculateScore(validHand, {
      ...childRon,
      riichi: 'none',
      ippatsu: true,
    });
    expect(ippatsuNoRiichi.ok).toBe(false);
    if (!ippatsuNoRiichi.ok) expect(ippatsuNoRiichi.error.code).toBe('INVALID_CONTEXT');

    // 同時成立しない特殊役（嶺上開花＋海底摸月、槍槓＋河底撈魚、一発＋嶺上開花、天和＋リーチ）
    const handWithAnkan: HandInput = {
      closedTiles: ['2m', '3m', '4m', '3p', '4p', '5p', '4s', '5s', '9m', '9m'],
      melds: [{ type: 'ankan', tiles: ['1z', '1z', '1z', '1z'] }],
      winTile: '6s',
    };
    const rinshanHaitei = calculateScore(handWithAnkan, {
      isDealer: false,
      winType: 'tsumo',
      roundWind: 'east',
      seatWind: 'south',
      rinshan: true,
      haitei: true,
    });
    expect(rinshanHaitei.ok).toBe(false);
    if (!rinshanHaitei.ok) expect(rinshanHaitei.error.code).toBe('INVALID_CONTEXT');

    const chankanHoutei = calculateScore(validHand, {
      ...childRon,
      chankan: true,
      houtei: true,
    });
    expect(chankanHoutei.ok).toBe(false);
    if (!chankanHoutei.ok) expect(chankanHoutei.error.code).toBe('INVALID_CONTEXT');

    const ippatsuRinshan = calculateScore(handWithAnkan, {
      isDealer: false,
      winType: 'tsumo',
      roundWind: 'east',
      seatWind: 'south',
      riichi: 'riichi',
      ippatsu: true,
      rinshan: true,
    });
    expect(ippatsuRinshan.ok).toBe(false);
    if (!ippatsuRinshan.ok) expect(ippatsuRinshan.error.code).toBe('INVALID_CONTEXT');

    const tenhouRiichi = calculateScore(validHand, {
      isDealer: true,
      winType: 'tsumo',
      roundWind: 'east',
      seatWind: 'east',
      riichi: 'riichi',
      tenhou: true,
    });
    expect(tenhouRiichi.ok).toBe(false);
    if (!tenhouRiichi.ok) expect(tenhouRiichi.error.code).toBe('INVALID_CONTEXT');

    // 三人打ちで存在しない北家（seatWind: 'north'）を指定した場合は拒否する
    const sanmaValidHand: HandInput = {
      closedTiles: ['1p', '2p', '3p', '4p', '5p', '6p', '2s', '3s', '4s', '6s', '7s', '9m', '9m'],
      melds: [],
      winTile: '8s',
    };
    const sanmaNorthSeat = calculateScore(
      sanmaValidHand,
      {
        ...childRon,
        seatWind: 'north',
      },
      { playerCount: 3 },
    );
    expect(sanmaNorthSeat.ok).toBe(false);
    if (!sanmaNorthSeat.ok) expect(sanmaNorthSeat.error.code).toBe('INVALID_CONTEXT');
  });
});
