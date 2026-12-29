import { describe, expect, it } from 'vitest';
import { calculateScore, type HandInput, type RoundContext } from '../index.js';

const childRon: RoundContext = {
  isDealer: false,
  winType: 'ron',
  roundWind: 'east',
  seatWind: 'south',
};

const yakuIds = (yaku: readonly { id: string }[]): string[] => yaku.map((y) => y.id);

describe('役判定・排他制御・役満・複合ルール', () => {
  it('食いタン ON/OFF を制御できる', () => {
    const hand: HandInput = {
      closedTiles: ['3p', '4p', '5p', '4s', '5s', '6s', '7s', '8s', '6m', '6m'],
      melds: [{ type: 'chi', tiles: ['2m', '3m', '4m'] }],
      winTile: '6s',
    };

    const on = calculateScore(hand, childRon, { kuitan: true });
    expect(on.ok).toBe(true);
    if (on.ok) expect(yakuIds(on.result.yaku)).toContain('tanyao');

    const off = calculateScore(hand, childRon, { kuitan: false });
    expect(off.ok).toBe(false);
    if (!off.ok) expect(off.error.code).toBe('NO_YAKU');
  });

  it('上位役成立時に下位役を重複カウントしない（二盃口/純チャン/清一色/混老頭/両立直）', () => {
    // 二盃口 + 清一色 + 断么九（一盃口・混一色は付かない）
    const ryanpeikouHand: HandInput = {
      closedTiles: ['2m', '2m', '3m', '3m', '4m', '4m', '6m', '6m', '7m', '7m', '8m', '8m', '5m'],
      melds: [],
      winTile: '5m',
    };
    const res1 = calculateScore(ryanpeikouHand, {
      ...childRon,
      riichi: 'double_riichi',
    });
    expect(res1.ok).toBe(true);
    if (res1.ok) {
      const ids = yakuIds(res1.result.yaku);
      expect(ids).toContain('ryanpeikou');
      expect(ids).not.toContain('iipeikou');
      expect(ids).toContain('chinitsu');
      expect(ids).not.toContain('honitsu');
      expect(ids).toContain('double_riichi');
      expect(ids).not.toContain('riichi');
    }

    // 純チャン（チャンタは付かない）
    const junchanHand: HandInput = {
      closedTiles: ['1m', '2m', '3m', '7m', '8m', '9m', '1p', '2p', '3p', '7s', '8s', '9s', '9p'],
      melds: [],
      winTile: '9p',
    };
    const res2 = calculateScore(junchanHand, childRon);
    expect(res2.ok).toBe(true);
    if (res2.ok) {
      const ids = yakuIds(res2.result.yaku);
      expect(ids).toContain('junchan');
      expect(ids).not.toContain('chanta');
    }

    // 混老頭 + 対々和（チャンタは付かない）
    const honroutouHand: HandInput = {
      closedTiles: ['1m', '1m', '1m', '9m', '9m', '9m', '1p', '1p', '1p', '9s', '9s', '1z', '1z'],
      melds: [],
      winTile: '1z',
    };
    const res3 = calculateScore(honroutouHand, childRon);
    expect(res3.ok).toBe(true);
    if (res3.ok) {
      const ids = yakuIds(res3.result.yaku);
      expect(ids).toContain('honroutou');
      expect(ids).not.toContain('chanta');
      expect(ids).toContain('toitoi');
    }
  });

  it('連風牌の刻子は場風・自風の 2 翻になる', () => {
    const hand: HandInput = {
      closedTiles: ['1z', '1z', '1z', '2m', '3m', '4m', '5p', '6p', '7p', '2s', '3s', '4s', '9m'],
      melds: [],
      winTile: '9m',
    };
    const res = calculateScore(hand, {
      isDealer: true,
      winType: 'ron',
      roundWind: 'east',
      seatWind: 'east',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const ids = yakuIds(res.result.yaku);
    expect(ids).toContain('yakuhai_round_wind');
    expect(ids).toContain('yakuhai_seat_wind');
    expect(res.result.han).toBe(2);
  });

  it('役満成立時は通常役・ドラを加算しない', () => {
    const daisangen: HandInput = {
      closedTiles: ['5z', '5z', '5z', '6z', '6z', '6z', '7z', '7z', '7z', '1m', '2m', '3m', '9p'],
      melds: [],
      winTile: '9p',
      doraIndicators: ['4z', '5z', '6z'],
    };
    const res = calculateScore(daisangen, {
      ...childRon,
      riichi: 'riichi',
      ippatsu: true,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.result.isYakuman).toBe(true);
    expect(res.result.rank).toBe('yakuman');
    expect(res.result.yaku).toHaveLength(1);
    expect(res.result.yaku[0]?.id).toBe('daisangen');
    expect(res.result.payment.baseWinPoints).toBe(32000);
  });

  it('ダブル役満 ON/OFF（四暗刻単騎・国士13面・大四喜・純正九蓮）', () => {
    // 国士13面待ち
    const kokushi13: HandInput = {
      closedTiles: ['1m', '9m', '1p', '9p', '1s', '9s', '1z', '2z', '3z', '4z', '5z', '6z', '7z'],
      melds: [],
      winTile: '1z',
    };
    const k1 = calculateScore(kokushi13, childRon, { doubleYakuman: false });
    expect(k1.ok).toBe(true);
    if (k1.ok) expect(k1.result.yakumanMultiplier).toBe(1);

    const k2 = calculateScore(kokushi13, childRon, { doubleYakuman: true });
    expect(k2.ok).toBe(true);
    if (k2.ok) {
      expect(k2.result.yakumanMultiplier).toBe(2);
      expect(k2.result.rank).toBe('double_yakuman');
      expect(k2.result.payment.baseWinPoints).toBe(64000);
    }

    // 四暗刻単騎
    const suuankouTanki: HandInput = {
      closedTiles: ['1m', '1m', '1m', '2p', '2p', '2p', '3s', '3s', '3s', '9s', '9s', '9s', '5z'],
      melds: [],
      winTile: '5z',
    };
    const s2 = calculateScore(suuankouTanki, childRon, { doubleYakuman: true });
    expect(s2.ok).toBe(true);
    if (s2.ok) expect(s2.result.yakumanMultiplier).toBe(2);

    // 純正九蓮宝燈
    const junsei: HandInput = {
      closedTiles: ['1m', '1m', '1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m', '9m', '9m'],
      melds: [],
      winTile: '5m',
    };
    const j2 = calculateScore(junsei, childRon, { doubleYakuman: true });
    expect(j2.ok).toBe(true);
    if (j2.ok) expect(j2.result.yakumanMultiplier).toBe(2);
  });

  it('役満の複合 ON/OFF（大四喜 + 字一色）', () => {
    const hand: HandInput = {
      closedTiles: ['1z', '1z', '1z', '2z', '2z', '2z', '3z', '3z', '3z', '4z', '4z', '4z', '5z'],
      melds: [],
      winTile: '5z',
    };

    // 複合 ON + ダブル ON: 大四喜(2) + 四暗刻単騎(2) + 字一色(1) = 5倍役満
    const multiOn = calculateScore(hand, childRon, {
      multipleYakuman: true,
      doubleYakuman: true,
    });
    expect(multiOn.ok).toBe(true);
    if (multiOn.ok) {
      expect(multiOn.result.yakumanMultiplier).toBe(5);
      expect(multiOn.result.payment.baseWinPoints).toBe(160000);
    }

    // 複合 OFF + ダブル ON: 最大単体倍率 2 倍上限
    const multiOffDoubleOn = calculateScore(hand, childRon, {
      multipleYakuman: false,
      doubleYakuman: true,
    });
    expect(multiOffDoubleOn.ok).toBe(true);
    if (multiOffDoubleOn.ok) {
      expect(multiOffDoubleOn.result.yakumanMultiplier).toBe(2);
      expect(multiOffDoubleOn.result.payment.baseWinPoints).toBe(64000);
    }

    // 複合 OFF + ダブル OFF: 1 倍上限
    const singleOnly = calculateScore(hand, childRon, {
      multipleYakuman: false,
      doubleYakuman: false,
    });
    expect(singleOnly.ok).toBe(true);
    if (singleOnly.ok) {
      expect(singleOnly.result.yakumanMultiplier).toBe(1);
      expect(singleOnly.result.payment.baseWinPoints).toBe(32000);
    }
  });

  it('数え役満 ON/OFF を制御できる（13 翻以上）', () => {
    // リーチ(1) + 一発(1) + 清一色(6) + 平和(1) + 断么九(1) + 一盃口(1) + ドラ3(3) = 14翻
    const hand: HandInput = {
      closedTiles: ['2m', '2m', '3m', '3m', '4m', '4m', '5m', '6m', '7m', '8m', '8m', '5m', '6m'],
      melds: [],
      winTile: '7m',
      doraIndicators: ['1m', '4m'], // 2m×2 + 5m×2 = 4ドラ → 15翻
    };
    const ctx: RoundContext = {
      ...childRon,
      riichi: 'riichi',
      ippatsu: true,
    };

    const on = calculateScore(hand, ctx, { kazoeYakuman: true });
    expect(on.ok).toBe(true);
    if (on.ok) {
      expect(on.result.isKazoeYakuman).toBe(true);
      expect(on.result.rank).toBe('kazoe_yakuman');
      expect(on.result.payment.baseWinPoints).toBe(32000);
    }

    const off = calculateScore(hand, ctx, { kazoeYakuman: false });
    expect(off.ok).toBe(true);
    if (off.ok) {
      expect(off.result.isKazoeYakuman).toBe(false);
      expect(off.result.rank).toBe('sanbaiman');
      expect(off.result.payment.baseWinPoints).toBe(24000);
    }
  });

  it('その他の役満（緑一色・清老頭・小四喜・四槓子・天和・地和）を判定する', () => {
    // 緑一色
    const ryuu = calculateScore(
      {
        closedTiles: ['2s', '3s', '4s', '2s', '3s', '4s', '6s', '6s', '6s', '8s', '8s', '6z', '6z'],
        melds: [],
        winTile: '6z',
      },
      childRon,
    );
    expect(ryuu.ok).toBe(true);
    if (ryuu.ok) expect(yakuIds(ryuu.result.yaku)).toContain('ryuuiisou');

    // 清老頭
    const chinrou = calculateScore(
      {
        closedTiles: ['1m', '1m', '1m', '9m', '9m', '9m', '1p', '1p', '1p', '9p', '9p', '1s', '1s'],
        melds: [],
        winTile: '9p',
      },
      childRon,
    );
    expect(chinrou.ok).toBe(true);
    if (chinrou.ok) expect(yakuIds(chinrou.result.yaku)).toContain('chinroutou');

    // 小四喜
    const shousuu = calculateScore(
      {
        closedTiles: ['1z', '1z', '1z', '2z', '2z', '2z', '3z', '3z', '3z', '4z', '1m', '2m', '3m'],
        melds: [],
        winTile: '4z',
      },
      childRon,
    );
    expect(shousuu.ok).toBe(true);
    if (shousuu.ok) expect(yakuIds(shousuu.result.yaku)).toContain('shousuushii');

    // 四槓子
    const suukan = calculateScore(
      {
        closedTiles: ['5m'],
        melds: [
          { type: 'ankan', tiles: ['1m', '1m', '1m', '1m'] },
          { type: 'minkan', tiles: ['2p', '2p', '2p', '2p'] },
          { type: 'kakan', tiles: ['3s', '3s', '3s', '3s'] },
          { type: 'minkan', tiles: ['5z', '5z', '5z', '5z'] },
        ],
        winTile: '5m',
      },
      childRon,
    );
    expect(suukan.ok).toBe(true);
    if (suukan.ok) expect(yakuIds(suukan.result.yaku)).toContain('suukantsu');

    // 天和
    const tenhou = calculateScore(
      {
        closedTiles: ['1m', '2m', '3m', '4p', '5p', '6p', '7s', '8s', '9s', '1z', '1z', '1z', '9m'],
        melds: [],
        winTile: '9m',
      },
      { isDealer: true, winType: 'tsumo', roundWind: 'east', seatWind: 'east', tenhou: true },
    );
    expect(tenhou.ok).toBe(true);
    if (tenhou.ok) expect(yakuIds(tenhou.result.yaku)).toContain('tenhou');

    // 地和
    const chiihou = calculateScore(
      {
        closedTiles: ['1m', '2m', '3m', '4p', '5p', '6p', '7s', '8s', '9s', '1z', '1z', '1z', '9m'],
        melds: [],
        winTile: '9m',
      },
      { isDealer: false, winType: 'tsumo', roundWind: 'east', seatWind: 'south', chiihou: true },
    );
    expect(chiihou.ok).toBe(true);
    if (chiihou.ok) expect(yakuIds(chiihou.result.yaku)).toContain('chiihou');
  });
});
