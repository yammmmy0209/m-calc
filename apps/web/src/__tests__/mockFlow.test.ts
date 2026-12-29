import { calculateScore, DEFAULT_RULE_CONFIG } from '@mahjong/mahjong-core';
import { DefaultHandLayoutAnalyzer } from '@mahjong/vision-core';
import { describe, expect, it } from 'vitest';
import {
  createMockCapturedImage,
  MockTileDetector,
} from '../adapters/mockTileDetector.js';
import {
  createEditableHandFromLayout,
  createInitialDraftRoundContext,
  deriveCurrentWarnings,
  getMissingRoundContextLabels,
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
});
