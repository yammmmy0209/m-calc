import { calculateScore, DEFAULT_RULE_CONFIG } from '@mahjong/mahjong-core';
import { DefaultHandLayoutAnalyzer } from '@mahjong/vision-core';
import { describe, expect, it } from 'vitest';
import {
  createMockCapturedImage,
  MockTileDetector,
} from '../adapters/mockTileDetector.js';
import {
  appendTileToHand,
  countBaseTileUsage,
  createEditableHandFromLayout,
  createEmptyEditableHand,
  createInitialDraftRoundContext,
  deriveCurrentWarnings,
  getMissingRoundContextLabels,
  removeLastTileFromHand,
  removeTileFromHand,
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
});
