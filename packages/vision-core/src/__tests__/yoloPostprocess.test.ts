import { getClassIdByLabel, NUM_CLASSES } from '@mahjong/model-assets';
import { describe, expect, it } from 'vitest';
import {
  classWiseNms,
  computeIoU,
  computeLetterboxTransform,
  parseYoloOutput,
  unletterboxToNormalizedBox,
} from '../yoloPostprocess.js';
import type { TileDetection } from '../types.js';

describe('yoloPostprocess', () => {
  it('16:9 横長画像のレターボックス変換と逆変換が正確に 0.0〜1.0 へ戻る', () => {
    const transform = computeLetterboxTransform(1280, 720, 640, 640);
    expect(transform.scale).toBeCloseTo(0.5, 5);
    expect(transform.padX).toBeCloseTo(0, 5);
    expect(transform.padY).toBeCloseTo(140, 5);

    // 元画像上で x=128..256 (0.1..0.2), y=180..360 (0.25..0.5) のボックス
    // 640x640 レターボックス座標では x=64..128 (cx=96, w=64), y=230..320 (cy=275, h=90)
    const box = unletterboxToNormalizedBox(96, 275, 64, 90, transform);
    expect(box.x).toBeCloseTo(0.1, 4);
    expect(box.y).toBeCloseTo(0.25, 4);
    expect(box.width).toBeCloseTo(0.1, 4);
    expect(box.height).toBeCloseTo(0.25, 4);
  });

  it('クラス別 NMS が同クラスの重複を抑制し、別クラスの重なりは保持する', () => {
    const dets: TileDetection[] = [
      {
        id: 'a1',
        label: '1m',
        confidence: 0.92,
        box: { x: 0.1, y: 0.4, width: 0.06, height: 0.14 },
      },
      {
        id: 'a2',
        label: '1m',
        confidence: 0.78,
        box: { x: 0.105, y: 0.405, width: 0.06, height: 0.14 },
      },
      {
        id: 'b1',
        label: '2m',
        confidence: 0.85,
        box: { x: 0.102, y: 0.402, width: 0.06, height: 0.14 },
      },
      {
        id: 'a3',
        label: '1m',
        confidence: 0.88,
        box: { x: 0.3, y: 0.4, width: 0.06, height: 0.14 },
      },
    ];

    expect(computeIoU(dets[0]!.box, dets[1]!.box)).toBeGreaterThan(0.7);
    const kept = classWiseNms(dets, 0.45);
    expect(kept.map((d) => d.id)).toEqual(['a1', 'a3', 'b1']);
  });

  it('[1, 4 + 38, 8400] 生テンソルからレターボックス逆変換・クラス別 NMS・低信頼度上位候補保持を行う', () => {
    const numAnchors = 8400;
    const rows = 4 + NUM_CLASSES;
    const tensor = new Float32Array(rows * numAnchors);
    const transform = computeLetterboxTransform(1280, 720, 640, 640);

    const setAnchor = (
      anchorIdx: number,
      cx: number,
      cy: number,
      w: number,
      h: number,
      scores: Readonly<Record<string, number>>,
    ) => {
      tensor[0 * numAnchors + anchorIdx] = cx;
      tensor[1 * numAnchors + anchorIdx] = cy;
      tensor[2 * numAnchors + anchorIdx] = w;
      tensor[3 * numAnchors + anchorIdx] = h;
      for (const [label, score] of Object.entries(scores)) {
        const classId = getClassIdByLabel(label as never);
        tensor[(4 + classId) * numAnchors + anchorIdx] = score;
      }
    };

    // アンカー 10 と 11 は同クラス (1m) の重複検出 → NMS で高スコアのみ残る
    setAnchor(10, 120, 320, 40, 60, { '1m': 0.91 });
    setAnchor(11, 122, 321, 40, 60, { '1m': 0.72 });

    // アンカー 50 は低信頼度 (0.52) → 上位 3 候補が保持される
    setAnchor(50, 260, 320, 40, 60, { '5p': 0.52, '0p': 0.31, '6p': 0.14, '4p': 0.03 });

    // アンカー 90 は閾値未満 (0.15) → 除外
    setAnchor(90, 400, 320, 40, 60, { '7z': 0.15 });

    const detections = parseYoloOutput(tensor, transform, {
      numAnchors,
      confidenceThreshold: 0.25,
      lowConfidenceThreshold: 0.65,
      iouThreshold: 0.45,
    });

    expect(detections).toHaveLength(2);

    const high = detections.find((d) => d.label === '1m');
    expect(high).toBeDefined();
    expect(high?.confidence).toBeCloseTo(0.91, 4);
    expect(high?.candidates).toBeUndefined();
    expect(high?.box.x).toBeGreaterThan(0);
    expect(high?.box.x).toBeLessThan(1);

    const low = detections.find((d) => d.label === '5p');
    expect(low).toBeDefined();
    expect(low?.confidence).toBeCloseTo(0.52, 4);
    expect(low?.candidates).toHaveLength(3);
    expect(low?.candidates?.map((c) => c.label)).toEqual(['5p', '0p', '6p']);
  });

  it('同一物理牌に対する異クラス高 IoU 重複検出（例: 5p と 0p）を 1 枚に統合し副候補へマージする', () => {
    const numAnchors = 100;
    const rows = 4 + NUM_CLASSES;
    const tensor = new Float32Array(rows * numAnchors);
    const transform = computeLetterboxTransform(1280, 720, 640, 640);

    const setAnchor = (
      anchorIdx: number,
      cx: number,
      cy: number,
      w: number,
      h: number,
      scores: Readonly<Record<string, number>>,
    ) => {
      tensor[0 * numAnchors + anchorIdx] = cx;
      tensor[1 * numAnchors + anchorIdx] = cy;
      tensor[2 * numAnchors + anchorIdx] = w;
      tensor[3 * numAnchors + anchorIdx] = h;
      for (const [label, score] of Object.entries(scores)) {
        const classId = getClassIdByLabel(label as never);
        tensor[(4 + classId) * numAnchors + anchorIdx] = score;
      }
    };

    // ほぼ同じ位置（IoU > 0.9）の隣接アンカーがそれぞれ 5p と 0p をトップ出力したケース
    setAnchor(5, 200, 320, 44, 64, { '5p': 0.56, '0p': 0.41 });
    setAnchor(6, 201, 321, 44, 64, { '0p': 0.51, '5p': 0.44 });
    // 隣に並んだ別の牌（IoU = 0）は抑制されないこと
    setAnchor(20, 260, 320, 44, 64, { '6p': 0.89 });

    const detections = parseYoloOutput(tensor, transform, {
      numAnchors,
      confidenceThreshold: 0.35,
      lowConfidenceThreshold: 0.65,
      iouThreshold: 0.45,
      crossClassIouThreshold: 0.7,
    });

    expect(detections).toHaveLength(2);
    expect(detections.map((d) => d.label)).toEqual(['6p', '5p']);
    const merged = detections.find((d) => d.label === '5p');
    expect(merged?.candidates?.map((c) => c.label)).toEqual(['5p', '0p']);
    expect(merged?.candidates?.[1]?.confidence).toBeCloseTo(0.51, 4);
  });
});
