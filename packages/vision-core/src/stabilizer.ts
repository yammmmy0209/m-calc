import type { ModelLabel } from '@mahjong/model-assets';
import type { DetectionResult, NormalizedBox, TileDetection } from './types.js';
import { computeIoU } from './yoloPostprocess.js';

/** FrameStabilizer の設定オプション */
export interface FrameStabilizerOptions {
  /** 保持する直近フレーム数（既定 5） */
  readonly windowSize?: number;
  /** 安定とみなす最小一致フレーム数（既定 3） */
  readonly minConsensusFrames?: number;
  /** 同一牌トラックとみなす IoU 閾値（既定 0.4） */
  readonly matchIouThreshold?: number;
}

/** 安定化結果 */
export interface StabilizedFrameResult {
  /** 多数決・座標平均で安定化された検出結果 */
  readonly result: DetectionResult;
  /** 十分なフレームで牌構成が安定一致したかどうか */
  readonly isStable: boolean;
  /** 現在のウィンドウ内フレーム数 */
  readonly frameCount: number;
  /** 最新フレームと一致した直近フレーム数 */
  readonly consensusCount: number;
}

interface TrackAccumulator {
  readonly detections: TileDetection[];
  readonly labelCounts: Map<ModelLabel, number>;
}

function averageBox(boxes: readonly NormalizedBox[]): NormalizedBox {
  const n = boxes.length;
  if (n === 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  let x = 0;
  let y = 0;
  let width = 0;
  let height = 0;
  for (const box of boxes) {
    x += box.x;
    y += box.y;
    width += box.width;
    height += box.height;
  }
  return {
    x: x / n,
    y: y / n,
    width: width / n,
    height: height / n,
  };
}

/**
 * 将来の Expo（リアルタイム連続スキャン）向けフレーム安定化クラス。
 * 直近 N フレームの検出結果を IoU で対応付け、多数決ラベル＋平均 BBox を返す。
 */
export class FrameStabilizer {
  private readonly windowSize: number;
  private readonly minConsensusFrames: number;
  private readonly matchIouThreshold: number;
  private readonly history: DetectionResult[] = [];

  constructor(options: FrameStabilizerOptions = {}) {
    this.windowSize = Math.max(1, options.windowSize ?? 5);
    this.minConsensusFrames = Math.max(
      1,
      Math.min(this.windowSize, options.minConsensusFrames ?? 3),
    );
    this.matchIouThreshold = options.matchIouThreshold ?? 0.4;
  }

  /** 保持しているフレーム履歴をクリアする */
  reset(): void {
    this.history.length = 0;
  }

  /** ウィンドウサイズを取得する */
  getWindowSize(): number {
    return this.windowSize;
  }

  /** 新しいフレームの検出結果を追加し、安定化された結果を返す */
  push(frame: DetectionResult): StabilizedFrameResult {
    this.history.push(frame);
    if (this.history.length > this.windowSize) {
      this.history.shift();
    }

    const tracks: TrackAccumulator[] = [];

    for (const histFrame of this.history) {
      const usedTrackIndices = new Set<number>();

      for (const det of histFrame.detections) {
        let bestIdx = -1;
        let bestIou = this.matchIouThreshold;

        for (let tIdx = 0; tIdx < tracks.length; tIdx++) {
          if (usedTrackIndices.has(tIdx)) {
            continue;
          }
          const track = tracks[tIdx];
          if (track === undefined) {
            continue;
          }
          const avg = averageBox(track.detections.map((d) => d.box));
          const iou = computeIoU(avg, det.box);
          if (iou >= bestIou) {
            bestIou = iou;
            bestIdx = tIdx;
          }
        }

        if (bestIdx >= 0) {
          const target = tracks[bestIdx];
          if (target !== undefined) {
            target.detections.push(det);
            target.labelCounts.set(
              det.label,
              (target.labelCounts.get(det.label) ?? 0) + 1,
            );
            usedTrackIndices.add(bestIdx);
          }
        } else {
          const counts = new Map<ModelLabel, number>();
          counts.set(det.label, 1);
          tracks.push({
            detections: [det],
            labelCounts: counts,
          });
          usedTrackIndices.add(tracks.length - 1);
        }
      }
    }

    // 過半数以上のフレームに出現したトラックを採用する
    const minAppearances = Math.ceil(this.history.length / 2);
    const stabilizedDetections: TileDetection[] = [];

    for (const track of tracks) {
      if (track.detections.length < minAppearances) {
        continue;
      }

      // ラベル多数決（同票時は信頼度合計が高い方を採用）
      let winningLabel: ModelLabel | undefined;
      let winningCount = -1;
      let winningScoreSum = -1;

      for (const [label, count] of track.labelCounts.entries()) {
        const scoreSum = track.detections
          .filter((d) => d.label === label)
          .reduce((acc, d) => acc + d.confidence, 0);

        if (
          count > winningCount ||
          (count === winningCount && scoreSum > winningScoreSum)
        ) {
          winningLabel = label;
          winningCount = count;
          winningScoreSum = scoreSum;
        }
      }

      if (winningLabel === undefined) {
        continue;
      }

      const matchingDets = track.detections.filter((d) => d.label === winningLabel);
      const avgConfidence =
        matchingDets.reduce((acc, d) => acc + d.confidence, 0) /
        Math.max(1, matchingDets.length);

      stabilizedDetections.push({
        id: `stable-${stabilizedDetections.length}`,
        label: winningLabel,
        confidence: avgConfidence,
        box: averageBox(track.detections.map((d) => d.box)),
      });
    }

    // 構成一致フレーム数を計算（牌マルチセットのシグネチャ比較）
    const signatureOf = (dets: readonly TileDetection[]): string =>
      dets
        .map((d) => d.label)
        .sort()
        .join(',');

    const currentSig = signatureOf(stabilizedDetections);
    const consensusCount = this.history.filter(
      (h) => signatureOf(h.detections) === currentSig,
    ).length;

    const isStable =
      this.history.length >= this.minConsensusFrames &&
      consensusCount >= this.minConsensusFrames &&
      stabilizedDetections.length > 0;

    return {
      result: {
        detections: stabilizedDetections,
        imageAspectRatio: frame.imageAspectRatio,
        ...(frame.inferenceTimeMs !== undefined
          ? { inferenceTimeMs: frame.inferenceTimeMs }
          : {}),
        ...(frame.backend !== undefined ? { backend: frame.backend } : {}),
      },
      isStable,
      frameCount: this.history.length,
      consensusCount,
    };
  }
}
