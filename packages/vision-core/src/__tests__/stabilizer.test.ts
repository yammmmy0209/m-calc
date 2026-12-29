import type { ModelLabel } from '@mahjong/model-assets';
import { describe, expect, it } from 'vitest';
import { FrameStabilizer } from '../stabilizer.js';
import type { DetectionResult } from '../types.js';

function makeFrame(labels: readonly ModelLabel[]): DetectionResult {
  return {
    imageAspectRatio: 16 / 9,
    backend: 'native',
    detections: labels.map((label, idx) => ({
      id: `f-${idx}`,
      label,
      confidence: 0.9,
      box: {
        x: 0.05 + idx * 0.065,
        y: 0.4,
        width: 0.055,
        height: 0.15,
      },
    })),
  };
}

describe('FrameStabilizer', () => {
  it('直近フレームの多数決で単発の誤検出を補正し、一定回数一致で安定判定する', () => {
    const stabilizer = new FrameStabilizer({
      windowSize: 5,
      minConsensusFrames: 3,
    });

    const normal: ModelLabel[] = ['1m', '2m', '3m', '5z'];
    const noisy: ModelLabel[] = ['1m', '2m', '4m', '5z'];

    const r1 = stabilizer.push(makeFrame(normal));
    expect(r1.isStable).toBe(false);

    const r2 = stabilizer.push(makeFrame(noisy));
    expect(r2.isStable).toBe(false);

    const r3 = stabilizer.push(makeFrame(normal));
    expect(r3.isStable).toBe(false);
    // 2 対 1 で 3m が多数決勝利
    expect(r3.result.detections.map((d) => d.label)).toEqual(normal);

    const r4 = stabilizer.push(makeFrame(normal));
    expect(r4.isStable).toBe(true);
    expect(r4.consensusCount).toBe(3);
    expect(r4.result.detections.map((d) => d.label)).toEqual(normal);

    stabilizer.reset();
    const afterReset = stabilizer.push(makeFrame(normal));
    expect(afterReset.frameCount).toBe(1);
    expect(afterReset.isStable).toBe(false);
  });
});
