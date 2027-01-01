import { MODEL_LABELS, NUM_CLASSES, type ModelLabel } from '@mahjong/model-assets';
import type { NormalizedBox, TileCandidate, TileDetection } from './types.js';

/** レターボックス前処理の幾何変換パラメータ */
export interface LetterboxTransform {
  readonly inputWidth: number;
  readonly inputHeight: number;
  readonly originalWidth: number;
  readonly originalHeight: number;
  readonly scale: number;
  readonly padX: number;
  readonly padY: number;
}

/** YOLO 生テンソル後処理オプション */
export interface YoloPostprocessOptions {
  /** クラス ID 順のラベル一覧（省略時は @mahjong/model-assets の 38 クラス） */
  readonly labels?: readonly ModelLabel[];
  /** クラス数（省略時は labels.length） */
  readonly numClasses?: number;
  /** アンカー数（省略時は 8400、テンソル長から自動計算可） */
  readonly numAnchors?: number;
  /** 検出採用の最小スコア閾値（既定 0.25） */
  readonly confidenceThreshold?: number;
  /** この閾値未満を低信頼度とみなし、上位 2〜3 候補を保持する（既定 0.65） */
  readonly lowConfidenceThreshold?: number;
  /** 低信頼度時に副候補として残す最小スコア（既定 0.05） */
  readonly candidateMinScore?: number;
  /** 保持する最大候補数（既定 3） */
  readonly maxCandidates?: number;
  /** クラス別 NMS の IoU 閾値（既定 0.45） */
  readonly iouThreshold?: number;
  /** 同一物理牌への異クラス重複検出を抑制する IoU 閾値（既定 0.70） */
  readonly crossClassIouThreshold?: number;
  /** 最大出力検出数（既定 64） */
  readonly maxDetections?: number;
}

interface RawCandidateBox {
  readonly classId: number;
  readonly label: ModelLabel;
  readonly confidence: number;
  readonly box: NormalizedBox;
  readonly candidates?: readonly TileCandidate[];
}

function clamp01(value: number): number {
  if (value <= 0) {
    return 0;
  }
  if (value >= 1) {
    return 1;
  }
  return value;
}

/**
 * 元画像サイズとモデル入力サイズからレターボックス変換パラメータを算出する
 */
export function computeLetterboxTransform(
  originalWidth: number,
  originalHeight: number,
  inputWidth = 640,
  inputHeight = 640,
): LetterboxTransform {
  const safeOrigW = originalWidth > 0 ? originalWidth : inputWidth;
  const safeOrigH = originalHeight > 0 ? originalHeight : inputHeight;
  const scale = Math.min(inputWidth / safeOrigW, inputHeight / safeOrigH);
  const resizedWidth = safeOrigW * scale;
  const resizedHeight = safeOrigH * scale;
  const padX = (inputWidth - resizedWidth) / 2;
  const padY = (inputHeight - resizedHeight) / 2;

  return {
    inputWidth,
    inputHeight,
    originalWidth: safeOrigW,
    originalHeight: safeOrigH,
    scale,
    padX,
    padY,
  };
}

/**
 * モデル入力空間上の中心・幅・高さ (cx, cy, w, h) を
 * レターボックス逆変換し、元画像基準の正規化座標 (0.0〜1.0) へ変換する
 */
export function unletterboxToNormalizedBox(
  cx: number,
  cy: number,
  w: number,
  h: number,
  transform: LetterboxTransform,
): NormalizedBox {
  const { originalWidth, originalHeight, scale, padX, padY } = transform;
  const denomW = scale * originalWidth;
  const denomH = scale * originalHeight;

  const x1 = clamp01((cx - w / 2 - padX) / denomW);
  const y1 = clamp01((cy - h / 2 - padY) / denomH);
  const x2 = clamp01((cx + w / 2 - padX) / denomW);
  const y2 = clamp01((cy + h / 2 - padY) / denomH);

  return {
    x: x1,
    y: y1,
    width: Math.max(0, x2 - x1),
    height: Math.max(0, y2 - y1),
  };
}

/**
 * 正規化バウンディングボックス同士の IoU（Intersection over Union）を算出する
 */
export function computeIoU(a: NormalizedBox, b: NormalizedBox): number {
  const ax1 = a.x;
  const ay1 = a.y;
  const ax2 = a.x + a.width;
  const ay2 = a.y + a.height;

  const bx1 = b.x;
  const by1 = b.y;
  const bx2 = b.x + b.width;
  const by2 = b.y + b.height;

  const interX1 = Math.max(ax1, bx1);
  const interY1 = Math.max(ay1, by1);
  const interX2 = Math.min(ax2, bx2);
  const interY2 = Math.min(ay2, by2);

  const interW = Math.max(0, interX2 - interX1);
  const interH = Math.max(0, interY2 - interY1);
  const interArea = interW * interH;

  if (interArea <= 0) {
    return 0;
  }

  const areaA = Math.max(0, a.width) * Math.max(0, a.height);
  const areaB = Math.max(0, b.width) * Math.max(0, b.height);
  const unionArea = areaA + areaB - interArea;

  return unionArea > 0 ? interArea / unionArea : 0;
}

/**
 * クラス別 NMS（Non-Maximum Suppression）を実行する純粋関数
 */
export function classWiseNms(
  detections: readonly TileDetection[],
  iouThreshold = 0.45,
  maxDetections = 64,
): TileDetection[] {
  const byLabel = new Map<ModelLabel, TileDetection[]>();
  for (const det of detections) {
    const group = byLabel.get(det.label);
    if (group !== undefined) {
      group.push(det);
    } else {
      byLabel.set(det.label, [det]);
    }
  }

  const kept: TileDetection[] = [];
  for (const group of byLabel.values()) {
    group.sort((a, b) => b.confidence - a.confidence);
    const suppressed = new Uint8Array(group.length);

    for (let i = 0; i < group.length; i++) {
      if (suppressed[i] === 1) {
        continue;
      }
      const current = group[i];
      if (current === undefined) {
        continue;
      }
      kept.push(current);

      for (let j = i + 1; j < group.length; j++) {
        if (suppressed[j] === 1) {
          continue;
        }
        const other = group[j];
        if (other === undefined) {
          continue;
        }
        if (computeIoU(current.box, other.box) >= iouThreshold) {
          suppressed[j] = 1;
        }
      }
    }
  }

  kept.sort((a, b) => b.confidence - a.confidence);
  return kept.slice(0, maxDetections);
}

/**
 * 同一物理牌に対して異クラス（例: 5p と 0p）の高 IoU 重複検出が発生した際、
 * 最高信頼度の 1 件のみを残し、抑制した異クラス候補を上位候補（candidates）へ統合する純粋関数
 */
export function suppressCrossClassDuplicates(
  detections: readonly TileDetection[],
  crossClassIouThreshold = 0.7,
  maxCandidates = 3,
): TileDetection[] {
  if (crossClassIouThreshold >= 1 || detections.length <= 1) {
    return [...detections];
  }

  const sorted = [...detections].sort((a, b) => b.confidence - a.confidence);
  const suppressed = new Uint8Array(sorted.length);
  const cappedMax = Math.max(2, Math.min(5, maxCandidates));
  const kept: TileDetection[] = [];

  for (let i = 0; i < sorted.length; i++) {
    if (suppressed[i] === 1) {
      continue;
    }
    const primary = sorted[i];
    if (primary === undefined) {
      continue;
    }

    const candidateMap = new Map<ModelLabel, number>();
    candidateMap.set(primary.label, primary.confidence);
    if (primary.candidates !== undefined) {
      for (const cand of primary.candidates) {
        const prev = candidateMap.get(cand.label) ?? 0;
        if (cand.confidence > prev) {
          candidateMap.set(cand.label, cand.confidence);
        }
      }
    }

    let mergedOther = false;
    for (let j = i + 1; j < sorted.length; j++) {
      if (suppressed[j] === 1) {
        continue;
      }
      const other = sorted[j];
      if (other === undefined) {
        continue;
      }
      if (
        other.label !== primary.label &&
        computeIoU(primary.box, other.box) >= crossClassIouThreshold
      ) {
        suppressed[j] = 1;
        mergedOther = true;
        const prev = candidateMap.get(other.label) ?? 0;
        if (other.confidence > prev) {
          candidateMap.set(other.label, other.confidence);
        }
        if (other.candidates !== undefined) {
          for (const cand of other.candidates) {
            const prevCand = candidateMap.get(cand.label) ?? 0;
            if (cand.confidence > prevCand) {
              candidateMap.set(cand.label, cand.confidence);
            }
          }
        }
      }
    }

    if (mergedOther) {
      const mergedCandidates: TileCandidate[] = [...candidateMap.entries()]
        .map(([label, confidence]) => ({ label, confidence }))
        .sort((a, b) => b.confidence - a.confidence)
        .slice(0, cappedMax);
      kept.push({
        ...primary,
        candidates: mergedCandidates,
      });
    } else {
      kept.push(primary);
    }
  }

  return kept;
}

/**
 * YOLO11 生出力テンソル [1, 4 + numClasses, numAnchors] をパースし、
 * レターボックス逆変換・クラス別 NMS・低信頼度時の上位 2〜3 候補保持を行う。
 */
export function parseYoloOutput(
  tensorData: Float32Array | readonly number[],
  transform: LetterboxTransform,
  options: YoloPostprocessOptions = {},
): TileDetection[] {
  const labels = options.labels ?? MODEL_LABELS;
  const numClasses = options.numClasses ?? (labels.length || NUM_CLASSES);
  const rows = 4 + numClasses;
  if (rows <= 4 || tensorData.length === 0) {
    return [];
  }

  const numAnchors = options.numAnchors ?? Math.floor(tensorData.length / rows);
  if (numAnchors <= 0 || tensorData.length < rows * numAnchors) {
    return [];
  }

  const confidenceThreshold = options.confidenceThreshold ?? 0.25;
  const lowConfidenceThreshold = options.lowConfidenceThreshold ?? 0.65;
  const candidateMinScore = options.candidateMinScore ?? 0.05;
  const maxCandidates = Math.max(2, Math.min(5, options.maxCandidates ?? 3));
  const iouThreshold = options.iouThreshold ?? 0.45;
  const crossClassIouThreshold = options.crossClassIouThreshold ?? 0.7;
  const maxDetections = options.maxDetections ?? 64;

  const rawBoxes: RawCandidateBox[] = [];

  for (let i = 0; i < numAnchors; i++) {
    let bestClassId = -1;
    let bestScore = -Infinity;

    for (let c = 0; c < numClasses; c++) {
      const score = tensorData[(4 + c) * numAnchors + i] ?? 0;
      if (score > bestScore) {
        bestScore = score;
        bestClassId = c;
      }
    }

    if (bestClassId < 0 || bestScore < confidenceThreshold) {
      continue;
    }

    const bestLabel = labels[bestClassId];
    if (bestLabel === undefined) {
      continue;
    }

    const cx = tensorData[0 * numAnchors + i] ?? 0;
    const cy = tensorData[1 * numAnchors + i] ?? 0;
    const w = tensorData[2 * numAnchors + i] ?? 0;
    const h = tensorData[3 * numAnchors + i] ?? 0;

    if (w <= 0 || h <= 0) {
      continue;
    }

    const box = unletterboxToNormalizedBox(cx, cy, w, h, transform);
    if (box.width <= 0 || box.height <= 0) {
      continue;
    }

    let candidates: TileCandidate[] | undefined;
    if (bestScore < lowConfidenceThreshold) {
      // 低信頼度時は上位 2〜3 候補を抽出する
      const top: { classId: number; score: number }[] = [];
      for (let c = 0; c < numClasses; c++) {
        const score = tensorData[(4 + c) * numAnchors + i] ?? 0;
        if (score <= 0) {
          continue;
        }
        if (top.length < maxCandidates) {
          top.push({ classId: c, score });
          top.sort((a, b) => b.score - a.score);
        } else {
          const last = top[top.length - 1];
          if (last !== undefined && score > last.score) {
            top[top.length - 1] = { classId: c, score };
            top.sort((a, b) => b.score - a.score);
          }
        }
      }

      const filtered: TileCandidate[] = [];
      for (let k = 0; k < top.length; k++) {
        const item = top[k];
        if (item === undefined) {
          continue;
        }
        const label = labels[item.classId];
        if (label === undefined) {
          continue;
        }
        // 最低 2 候補（存在すれば）までは保持し、3 候補目以降は candidateMinScore 以上のみ残す
        if (k < 2 || item.score >= candidateMinScore) {
          filtered.push({ label, confidence: item.score });
        }
      }
      candidates = filtered;
    }

    rawBoxes.push({
      classId: bestClassId,
      label: bestLabel,
      confidence: bestScore,
      box,
      candidates,
    });
  }

  const preNms: TileDetection[] = rawBoxes.map((item, idx) => ({
    id: `yolo-${idx}`,
    label: item.label,
    confidence: item.confidence,
    box: item.box,
    ...(item.candidates !== undefined ? { candidates: item.candidates } : {}),
  }));

  const afterClassNms = classWiseNms(preNms, iouThreshold, maxDetections * 2);
  const afterCrossNms = suppressCrossClassDuplicates(
    afterClassNms,
    crossClassIouThreshold,
    maxCandidates,
  ).slice(0, maxDetections);
  return afterCrossNms.map((det, idx) => ({
    ...det,
    id: `det-${idx}`,
  }));
}
