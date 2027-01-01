import { calculateScore, DEFAULT_RULE_CONFIG } from '@mahjong/mahjong-core';
import { DefaultHandLayoutAnalyzer } from '@mahjong/vision-core';
import { describe, expect, it, vi } from 'vitest';
import {
  createMockCapturedImage,
  MockTileDetector,
} from '../adapters/mockTileDetector.js';
import { scrollToPageTop } from '../adapters/viewportAdapter.js';
import {
  appendTileToHand,
  countBaseTileUsage,
  countTotalPhysicalTileUsage,
  createEditableHandFromLayout,
  createEditableTile,
  createEmptyEditableHand,
  createInitialDraftRoundContext,
  deriveCurrentWarnings,
  getMissingRoundContextLabels,
  hasSanmaViolations,
  removeLastTileFromHand,
  removeTileFromHand,
  sanitizeStateForPlayerCount,
  sortHandForResultDisplay,
  toggleSpecialContextFlag,
  toHandInput,
  toRoundContext,
} from '../types/handEditor.js';

describe('Web MockTileDetector + HandLayout + mahjong-core E2E フロー', () => {
  const analyzer = new DefaultHandLayoutAnalyzer();

  it('normal_closed シナリオは警告 0 件でドラ表示牌 9m → 実ドラ 1m が点数に反映される', async () => {
    const detector = new MockTileDetector('normal_closed');
    const image = createMockCapturedImage('normal_closed');
    const det = await detector.detect(image);
    const layout = analyzer.analyze(det.detections, det.imageAspectRatio);

    expect(layout.warnings).toHaveLength(0);
    expect(layout.closedTiles).toHaveLength(13);
    expect(layout.winTile?.tile).toBe('7p');

    // 未選択ドラフトは必須項目が不足していること
    const draft = createInitialDraftRoundContext();
    expect(getMissingRoundContextLabels(draft).length).toBeGreaterThan(0);
    expect(toRoundContext(draft)).toBeNull();

    // 場況選択＋ドラ表示牌 9m 追加
    const hand = {
      ...createEditableHandFromLayout(layout),
      doraIndicators: ['9m' as const],
    };
    const context = toRoundContext({
      ...draft,
      isDealer: false,
      winType: 'ron',
      riichi: 'none',
      roundWind: 'east',
      seatWind: 'south',
    });
    expect(context).not.toBeNull();

    const handInput = toHandInput(hand);
    expect(handInput).not.toBeNull();

    const outcome = calculateScore(handInput!, context!, DEFAULT_RULE_CONFIG);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.result.dora.omote[0]?.doraTile).toBe('1m');
      expect(outcome.result.dora.omoteCount).toBe(1);
      // 平和(1) + 三色同順(2) + ドラ(1) = 4翻 30符 = 7,700点
      expect(outcome.result.han).toBe(4);
      expect(outcome.result.payment.ronPay).toBe(7700);
    }
  });

  it('melds_ankan シナリオはポンと暗槓（back補完）を抽出し警告 0 件で計算できる', async () => {
    const detector = new MockTileDetector('melds_ankan');
    const det = await detector.detect(createMockCapturedImage('melds_ankan'));
    const layout = analyzer.analyze(det.detections, det.imageAspectRatio);

    expect(layout.warnings).toHaveLength(0);
    expect(layout.melds.map((m) => m.type)).toEqual(['pon', 'ankan']);
    expect(layout.melds[1]?.tiles.map((t) => t.tile)).toEqual([
      '6z', '6z', '6z', '6z',
    ]);
  });

  it('low_conf_uncertain と missing_tiles は期待どおりの警告フラグを返す', async () => {
    const detector = new MockTileDetector('low_conf_uncertain');
    const detLow = await detector.detect(
      createMockCapturedImage('low_conf_uncertain'),
    );
    const layoutLow = analyzer.analyze(
      detLow.detections,
      detLow.imageAspectRatio,
    );
    const codesLow = layoutLow.warnings.map((w) => w.code);
    expect(codesLow).toContain('LOW_CONFIDENCE_TILES');
    expect(codesLow).toContain('WIN_TILE_UNCERTAIN');

    detector.setMockScenario('missing_tiles');
    const detMiss = await detector.detect(
      createMockCapturedImage('missing_tiles'),
    );
    const layoutMiss = analyzer.analyze(
      detMiss.detections,
      detMiss.imageAspectRatio,
    );
    const editableMiss = createEditableHandFromLayout(layoutMiss);
    const derivedCodes = deriveCurrentWarnings(editableMiss).map((w) => w.code);
    expect(derivedCodes).toContain('TILE_COUNT_MISMATCH');
    expect(derivedCodes).toContain('LOW_CONFIDENCE_TILES');
    expect(derivedCodes).toContain('AMBIGUOUS_MELD');
  });

  it('連続入力ヘルパーで 14 枚連続追加・同種 4 枚上限・1 枚戻す・任意削除が正しく動作する', () => {
    let hand = createEmptyEditableHand();
    const sequence = [
      '1m', '2m', '3m', '4m', '0m', '6m',
      '1p', '2p', '3p', '7s', '8s', '9s', '5m', '5m',
    ] as const;

    const history: ('closed' | 'win')[] = [];
    for (const tile of sequence) {
      const res = appendTileToHand(hand, tile);
      expect(res.addedTo).not.toBeNull();
      hand = res.hand;
      history.push(res.addedTo!);
    }

    // 13 枚は門前、最後の 14 枚目はあがり牌に入る
    expect(hand.closedTiles).toHaveLength(13);
    expect(hand.winTile?.tile).toBe('5m');
    expect(history[13]).toBe('win');

    // 14 枚到達後は追加されない
    const overflow = appendTileToHand(hand, '1z');
    expect(overflow.addedTo).toBeNull();
    expect(overflow.hand.closedTiles).toHaveLength(13);

    // 1 枚戻すであがり牌が取り消される
    hand = removeLastTileFromHand(hand, history.pop());
    expect(hand.winTile).toBeNull();
    expect(hand.closedTiles).toHaveLength(13);

    // 同種 4 枚上限（0m + 5m×2 の状態で 5m を 2 枚追加すると 4 枚目で到達し、5 枚目は拒否される）
    hand = removeTileFromHand(hand, { kind: 'closed', index: 0 }); // 1m を削除して空きを作る（残り 2 枠）
    const add3rd = appendTileToHand(hand, '5m');
    expect(add3rd.addedTo).toBe('closed');
    const add4th = appendTileToHand(add3rd.hand, '5m');
    expect(add4th.addedTo).toBe('win');
    hand = removeTileFromHand(add4th.hand, { kind: 'closed', index: 0 }); // 2m を削除して空きを作る
    // すでに 0m(1) + 5m(3) = 4 枚なので 5m/0m は追加不可
    expect(countBaseTileUsage(hand).get('5m')).toBe(4);
    expect(appendTileToHand(hand, '5m').addedTo).toBeNull();
    expect(appendTileToHand(hand, '0m').addedTo).toBeNull();
  });

  it('計算結果表示向けに門前手牌とチー副露を理牌し、あがり牌は独立維持・元手牌は非破壊で保つ', () => {
    const unsortedHand = {
      ...createEmptyEditableHand(),
      closedTiles: [
        createEditableTile('7z'),
        createEditableTile('3s'),
        createEditableTile('0m'),
        createEditableTile('1p'),
        createEditableTile('5m'),
        createEditableTile('1z'),
        createEditableTile('4m'),
        createEditableTile('6m'),
        createEditableTile('2s'),
        createEditableTile('1s'),
      ],
      winTile: createEditableTile('2p'),
      melds: [
        {
          id: 'm-chi',
          type: 'chi' as const,
          tiles: [
            createEditableTile('6p', { isRotated: true }),
            createEditableTile('4p'),
            createEditableTile('0p'),
          ],
          ambiguous: false,
        },
      ],
    };

    const sorted = sortHandForResultDisplay(unsortedHand);

    // 萬子 → 筒子 → 索子 → 字牌、同数 5 は通常 5 → 赤 5 の順に理牌されること
    expect(sorted.closedTiles.map((t) => t.tile)).toEqual([
      '4m', '5m', '0m', '6m', '1p', '1s', '2s', '3s', '1z', '7z',
    ]);
    // あがり牌は門前に混ざらず維持されること
    expect(sorted.winTile?.tile).toBe('2p');
    // チー副露は昇順に整列されること
    expect(sorted.melds[0]?.tiles.map((t) => t.tile)).toEqual(['4p', '0p', '6p']);
    // 元の手牌配列は変更されないこと
    expect(unsortedHand.closedTiles.map((t) => t.tile)).toEqual([
      '7z', '3s', '0m', '1p', '5m', '1z', '4m', '6m', '2s', '1s',
    ]);
  });

  it('画面遷移用 scrollToPageTop がページ最上部へスクロールする', () => {
    const scrollTo = vi.fn();
    const prevWindow = globalThis.window;
    const prevDocument = globalThis.document;
    const docEl = { scrollTop: 320 };
    const bodyEl = { scrollTop: 180 };

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { scrollTo },
    });
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { documentElement: docEl, body: bodyEl },
    });

    try {
      scrollToPageTop();
      expect(scrollTo).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'auto' });
      expect(docEl.scrollTop).toBe(0);
      expect(bodyEl.scrollTop).toBe(0);
    } finally {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: prevWindow,
      });
      Object.defineProperty(globalThis, 'document', {
        configurable: true,
        value: prevDocument,
      });
    }
  });

  it('三麻⇔四麻モード切替時の kitaCount リセット・禁止ドラ表示牌除外と特殊役の排他切替が正しく動作する', () => {
    const sanmaTiles = [
      '1p', '2p', '3p', '4p', '5p', '6p', '1s', '2s', '3s', '5s', '6s', '1m', '1m',
    ] as const;
    const handWithKita = {
      ...createEmptyEditableHand(),
      closedTiles: sanmaTiles.map((t) => createEditableTile(t)),
      winTile: createEditableTile('7s'),
      doraIndicators: ['3m' as const, '9p' as const],
      kitaCount: 2,
    };
    const draftNorth = {
      ...createInitialDraftRoundContext(),
      isDealer: false,
      winType: 'tsumo' as const,
      riichi: 'riichi' as const,
      roundWind: 'east' as const,
      seatWind: 'north' as const,
    };

    // 三麻→四麻切替時: kitaCount が 0 にリセットされ四麻として正常に点数計算できること
    const to4p = sanitizeStateForPlayerCount(handWithKita, draftNorth, 4);
    expect(to4p.hand.kitaCount).toBe(0);
    const outcome4p = calculateScore(
      toHandInput(to4p.hand, 4)!,
      toRoundContext({ ...to4p.draft, seatWind: 'south' })!,
      DEFAULT_RULE_CONFIG,
    );
    expect(outcome4p.ok).toBe(true);

    // 四麻→三麻切替時: 自風の北が未選択へ戻り、禁止ドラ表示牌 3m が除去されること
    const to3p = sanitizeStateForPlayerCount(handWithKita, draftNorth, 3);
    expect(to3p.draft.seatWind).toBeNull();
    expect(to3p.hand.doraIndicators).toEqual(['9p']);

    // 物理 4 枚カウントに北抜きとドラ表示牌が含まれること
    const usage = countTotalPhysicalTileUsage(to3p.hand, 3);
    expect(usage.get('4z')).toBe(2);
    expect(usage.get('9p')).toBe(1);

    // 三麻違反検出（2m〜8m とチー副露）
    expect(hasSanmaViolations(to3p.hand)).toEqual({
      hasForbiddenTiles: false,
      hasChiMeld: false,
    });
    expect(
      hasSanmaViolations({
        ...to3p.hand,
        closedTiles: [createEditableTile('2m'), ...to3p.hand.closedTiles.slice(1)],
        melds: [
          {
            id: 'c1',
            type: 'chi',
            tiles: [
              createEditableTile('1p'),
              createEditableTile('2p'),
              createEditableTile('3p'),
            ],
            ambiguous: false,
          },
        ],
      }),
    ).toEqual({
      hasForbiddenTiles: true,
      hasChiMeld: true,
    });

    // 特殊役の排他切替（嶺上開花⇔海底摸月、一発⇔嶺上開花、槍槓⇔河底撈魚）
    let d = toggleSpecialContextFlag(draftNorth, 'ippatsu', true);
    expect(d.ippatsu).toBe(true);
    d = toggleSpecialContextFlag(d, 'rinshan', true);
    expect(d.rinshan).toBe(true);
    expect(d.ippatsu).toBe(false);
    d = toggleSpecialContextFlag(d, 'haitei', true);
    expect(d.haitei).toBe(true);
    expect(d.rinshan).toBe(false);

    let dRon = toggleSpecialContextFlag(
      { ...draftNorth, winType: 'ron' },
      'chankan',
      true,
    );
    expect(dRon.chankan).toBe(true);
    dRon = toggleSpecialContextFlag(dRon, 'houtei', true);
    expect(dRon.houtei).toBe(true);
    expect(dRon.chankan).toBe(false);
  });
});
