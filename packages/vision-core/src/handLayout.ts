import {
  getTileNumber,
  getTileSuit,
  isHonor,
  isValidTileCode,
  normalizeTile,
  type MeldType,
  type TileCode,
} from '@mahjong/mahjong-core';
import type { ModelLabel } from '@mahjong/model-assets';
import type {
  AnalyzedMeld,
  AnalyzedTile,
  HandLayoutAnalyzer,
  HandLayoutResult,
  LayoutWarning,
  TileCandidate,
  TileDetection,
} from './types.js';

/** DefaultHandLayoutAnalyzer の設定オプション */
export interface HandLayoutOptions {
  /** 低信頼度警告を出す信頼度閾値（既定 0.65） */
  readonly lowConfidenceThreshold?: number;
  /** 主軸からの垂直外れ値判定倍率（中央牌高さ比、既定 1.35） */
  readonly verticalOutlierHeightRatio?: number;
  /** ブロック分割を行う隣接ギャップ比（基準牌幅比、既定 0.42） */
  readonly groupGapRatio?: number;
  /** 同一ブロック内での和了牌分離ギャップ比（基準牌幅比、既定 0.22） */
  readonly winTileGapRatio?: number;
  /** 横倒し牌とみなす最小アスペクト比（既定 1.05） */
  readonly rotatedMinAspectRatio?: number;
  /** 横倒し牌とみなす中央アスペクト比に対する倍率（既定 1.22） */
  readonly rotatedRelativeAspectRatio?: number;
}

interface IsoTile {
  readonly detection: TileDetection;
  readonly cx: number;
  readonly cy: number;
  readonly w: number;
  readonly h: number;
  readonly aspect: number;
  s: number;
  t: number;
  isRotated: boolean;
  effWidth: number;
}

interface Axis2D {
  readonly mx: number;
  readonly my: number;
  readonly ux: number;
  readonly uy: number;
  readonly vx: number;
  readonly vy: number;
  readonly angleDeg: number;
}

interface TileCluster {
  readonly items: IsoTile[];
  readonly hasVerticalStack: boolean;
}

const DEFAULT_OPTIONS: Required<HandLayoutOptions> = {
  lowConfidenceThreshold: 0.65,
  verticalOutlierHeightRatio: 1.35,
  groupGapRatio: 0.42,
  winTileGapRatio: 0.22,
  rotatedMinAspectRatio: 1.05,
  rotatedRelativeAspectRatio: 1.22,
};

function median(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? 0;
  }
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.max(0, Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p)));
  return sorted[idx] ?? 0;
}

/** 2D 点群から 2D PCA で主軸（左→右）と直交軸を計算する */
function computePrincipalAxis(items: readonly IsoTile[]): Axis2D {
  const n = items.length;
  if (n === 0) {
    return { mx: 0, my: 0, ux: 1, uy: 0, vx: 0, vy: 1, angleDeg: 0 };
  }

  let sumX = 0;
  let sumY = 0;
  for (const item of items) {
    sumX += item.cx;
    sumY += item.cy;
  }
  const mx = sumX / n;
  const my = sumY / n;

  if (n === 1) {
    return { mx, my, ux: 1, uy: 0, vx: 0, vy: 1, angleDeg: 0 };
  }

  let cxx = 0;
  let cxy = 0;
  let cyy = 0;
  for (const item of items) {
    const dx = item.cx - mx;
    const dy = item.cy - my;
    cxx += dx * dx;
    cxy += dx * dy;
    cyy += dy * dy;
  }

  // 対称 2x2 共分散行列の最大固有値に対応する固有ベクトル
  const angle = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  let ux = Math.cos(angle);
  let uy = Math.sin(angle);

  // 常に左→右の向き（ux >= 0）に統一する
  if (ux < 0 || (Math.abs(ux) < 1e-9 && uy < 0)) {
    ux = -ux;
    uy = -uy;
  }

  const vx = -uy;
  const vy = ux;
  const angleDeg = (Math.atan2(uy, ux) * 180) / Math.PI;

  return { mx, my, ux, uy, vx, vy, angleDeg };
}

function projectOntoAxis(items: readonly IsoTile[], axis: Axis2D): void {
  for (const item of items) {
    const dx = item.cx - axis.mx;
    const dy = item.cy - axis.my;
    item.s = dx * axis.ux + dy * axis.uy;
    item.t = dx * axis.vx + dy * axis.vy;
  }
}

function isPerpendicularAngle(boxAngleDeg: number, axisAngleDeg: number): boolean {
  const rawDiff = Math.abs(boxAngleDeg - axisAngleDeg) % 180;
  const diff = rawDiff > 90 ? 180 - rawDiff : rawDiff;
  return diff >= 45;
}

function labelToTileCodeOrNull(label: ModelLabel): TileCode | null {
  if (label === 'back') {
    return null;
  }
  return isValidTileCode(label) ? label : null;
}

function normalizeLabelIfTile(label: ModelLabel): string | null {
  const tile = labelToTileCodeOrNull(label);
  return tile !== null ? normalizeTile(tile) : null;
}

/** 2 枚の牌が加槓の上下重なりペアかどうか判定する */
function isVerticalStackPair(
  a: IsoTile,
  b: IsoTile,
  basePitch: number,
  medianHeight: number,
): boolean {
  const ds = Math.abs(b.s - a.s);
  const dt = Math.abs(b.t - a.t);
  if (ds >= 0.55 * basePitch) {
    return false;
  }
  if (dt < 0.25 * basePitch || dt > 1.25 * medianHeight) {
    return false;
  }
  const normA = normalizeLabelIfTile(a.detection.label);
  const normB = normalizeLabelIfTile(b.detection.label);
  if (normA !== null && normB !== null && normA === normB) {
    return true;
  }
  return a.isRotated || b.isRotated;
}

/** 3 枚が順子（チー）を構成するか判定する */
function isValidChiTiles(tiles: readonly TileCode[]): boolean {
  if (tiles.length !== 3) {
    return false;
  }
  if (tiles.some((t) => isHonor(t))) {
    return false;
  }
  const first = tiles[0];
  if (first === undefined) {
    return false;
  }
  const suit = getTileSuit(first);
  if (tiles.some((t) => getTileSuit(t) !== suit)) {
    return false;
  }
  const nums = tiles.map((t) => getTileNumber(t)).sort((a, b) => a - b);
  return (nums[0] ?? 0) + 1 === nums[1] && (nums[1] ?? 0) + 1 === nums[2];
}

/** 全牌が同一基準牌（ポン / カン）か判定する */
function isAllSameBaseTile(tiles: readonly TileCode[]): boolean {
  if (tiles.length === 0) {
    return false;
  }
  const first = tiles[0];
  if (first === undefined) {
    return false;
  }
  const base = normalizeTile(first);
  return tiles.every((t) => normalizeTile(t) === base);
}

function buildCandidates(detection: TileDetection): readonly TileCandidate[] {
  if (detection.candidates !== undefined && detection.candidates.length > 0) {
    return detection.candidates;
  }
  return [{ label: detection.label, confidence: detection.confidence }];
}

function toAnalyzedTile(
  item: IsoTile,
  lowConfidenceThreshold: number,
  fallbackTileForBack?: TileCode,
): AnalyzedTile {
  const { detection } = item;
  const parsed = labelToTileCodeOrNull(detection.label);
  const isUnresolvedBack = parsed === null && fallbackTileForBack === undefined;
  const tile: TileCode = parsed ?? fallbackTileForBack ?? '5z';
  const isLowConfidence = detection.confidence < lowConfidenceThreshold || isUnresolvedBack;

  return {
    id: detection.id,
    tile,
    rawLabel: detection.label,
    confidence: detection.confidence,
    box: detection.box,
    candidates: buildCandidates(detection),
    isLowConfidence,
    isRotated: item.isRotated,
  };
}

/**
 * ブロックが副露（チー・ポン・明槓・加槓・暗槓）に該当するか判定する
 */
function classifyMeldCluster(
  cluster: TileCluster,
  totalInlierCount: number,
  lowConfidenceThreshold: number,
  meldIndex: number,
): AnalyzedMeld | null {
  const { items, hasVerticalStack } = cluster;
  const count = items.length;
  const backCount = items.filter((it) => it.detection.label === 'back').length;
  const rotatedCount = items.filter((it) => it.isRotated).length;

  // 1. 背面牌（back）を含むブロック → 暗槓候補
  if (backCount > 0 && (count === 4 || count === 3)) {
    const faceUpTiles = items
      .map((it) => labelToTileCodeOrNull(it.detection.label))
      .filter((t): t is TileCode => t !== null);
    const representative = faceUpTiles[0];
    const allFaceUpSame =
      faceUpTiles.length > 0 && isAllSameBaseTile(faceUpTiles);
    const ambiguous = count !== 4 || !allFaceUpSame;

    return {
      id: `meld-${meldIndex}`,
      type: 'ankan',
      tiles: items.map((it) =>
        toAnalyzedTile(it, lowConfidenceThreshold, representative),
      ),
      ambiguous,
    };
  }

  // 2. 上下重なり（加槓）を含む 4 枚ブロック
  if (hasVerticalStack && count === 4) {
    const analyzed = items.map((it) => toAnalyzedTile(it, lowConfidenceThreshold));
    const same = isAllSameBaseTile(analyzed.map((t) => t.tile));
    return {
      id: `meld-${meldIndex}`,
      type: 'kakan',
      tiles: analyzed,
      ambiguous: !same,
    };
  }

  // 3. 横倒し牌を含む 3 枚または 4 枚ブロック
  if (rotatedCount > 0 && (count === 3 || count === 4)) {
    const analyzed = items.map((it) => toAnalyzedTile(it, lowConfidenceThreshold));
    const tileCodes = analyzed.map((t) => t.tile);

    if (count === 4) {
      const same = isAllSameBaseTile(tileCodes);
      return {
        id: `meld-${meldIndex}`,
        type: hasVerticalStack ? 'kakan' : 'minkan',
        tiles: analyzed,
        ambiguous: !same || rotatedCount > 2,
      };
    }

    // 3 枚: ポン or チー
    if (isAllSameBaseTile(tileCodes)) {
      return {
        id: `meld-${meldIndex}`,
        type: 'pon',
        tiles: analyzed,
        ambiguous: rotatedCount > 1,
      };
    }
    if (isValidChiTiles(tileCodes)) {
      return {
        id: `meld-${meldIndex}`,
        type: 'chi',
        tiles: analyzed,
        ambiguous: rotatedCount > 1,
      };
    }
    return {
      id: `meld-${meldIndex}`,
      type: 'pon',
      tiles: analyzed,
      ambiguous: true,
    };
  }

  // 4. 横倒し牌も back も検出されなかった独立 4 枚同種ブロック（全体が 15 枚以上の槓構成時）
  if (count === 4 && totalInlierCount >= 15) {
    const analyzed = items.map((it) => toAnalyzedTile(it, lowConfidenceThreshold));
    if (isAllSameBaseTile(analyzed.map((t) => t.tile))) {
      return {
        id: `meld-${meldIndex}`,
        type: 'minkan',
        tiles: analyzed,
        ambiguous: true,
      };
    }
  }

  return null;
}

/**
 * 検出された牌 BBox 列から等方座標変換・2D PCA・外れ値除去・副露抽出・和了牌分離を行う
 * 標準の手牌レイアウト解析器（Pure TS / 副作用なし）
 */
export class DefaultHandLayoutAnalyzer implements HandLayoutAnalyzer {
  private readonly options: Required<HandLayoutOptions>;

  constructor(options: HandLayoutOptions = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  analyze(
    detections: readonly TileDetection[],
    imageAspectRatio: number,
  ): HandLayoutResult {
    const ratio = imageAspectRatio > 0 ? imageAspectRatio : 1;

    if (detections.length === 0) {
      return {
        closedTiles: [],
        winTile: null,
        melds: [],
        warnings: [
          {
            code: 'TILE_COUNT_MISMATCH',
            message: '牌が 0 枚しか見つかりませんでした（牌を追加するか撮り直してください）',
          },
          {
            code: 'WIN_TILE_UNCERTAIN',
            message: '最後にあがった牌（ツモ・ロンした牌）をタップして選んでください',
          },
        ],
        outlierDetections: [],
        closedAndWinCount: 0,
        expectedClosedAndWinCount: 14,
      };
    }

    // Step 1: 等方座標系へ変換（X に imageAspectRatio を掛けて縦横比歪みを解消）
    const isoTiles: IsoTile[] = detections.map((det) => {
      const w = det.box.width * ratio;
      const h = det.box.height;
      const cx = (det.box.x + det.box.width / 2) * ratio;
      const cy = det.box.y + det.box.height / 2;
      const aspect = h > 0 ? w / h : 1;
      return {
        detection: det,
        cx,
        cy,
        w,
        h,
        aspect,
        s: 0,
        t: 0,
        isRotated: false,
        effWidth: Math.min(w, h),
      };
    });

    const medianMaxSide = median(isoTiles.map((it) => Math.max(it.w, it.h)));
    const medianMinSide = median(isoTiles.map((it) => Math.min(it.w, it.h)));

    // Step 2: 1 パス目 2D PCA ＋ 垂直外れ値（背景の捨て牌ノイズ等）除去
    const firstAxis = computePrincipalAxis(isoTiles);
    projectOntoAxis(isoTiles, firstAxis);

    const medianT1 = median(isoTiles.map((it) => it.t));
    const outlierLimit = this.options.verticalOutlierHeightRatio * medianMaxSide;

    const inliers: IsoTile[] = [];
    const outliers: TileDetection[] = [];

    for (const item of isoTiles) {
      const verticalDev = Math.abs(item.t - medianT1);
      if (verticalDev <= outlierLimit) {
        inliers.push(item);
        continue;
      }

      // 加槓の上下重なり牌は垂直方向に少しズレるため、近接する手牌本体があるか確認して保護する
      const hasCloseStackNeighbor = isoTiles.some(
        (other) =>
          other !== item &&
          Math.abs(other.t - medianT1) <= outlierLimit * 0.7 &&
          Math.abs(other.s - item.s) < 0.65 * medianMinSide &&
          Math.abs(other.t - item.t) <= 1.25 * medianMaxSide,
      );

      if (hasCloseStackNeighbor) {
        inliers.push(item);
      } else {
        outliers.push(item.detection);
      }
    }

    // すべて外れ値になってしまった極端なケースの安全策
    const activeItems = inliers.length > 0 ? inliers : isoTiles;
    const finalOutliers = inliers.length > 0 ? outliers : [];

    // Step 3: インライアのみで 2 パス目 PCA を計算し、左→右ソート
    const axis = finalOutliers.length > 0 ? computePrincipalAxis(activeItems) : firstAxis;
    projectOntoAxis(activeItems, axis);
    activeItems.sort((a, b) => a.s - b.s || a.t - b.t);

    // Step 4: 横倒し牌（isRotated）判定と基準牌幅（basePitch）推定
    const medianAspect = median(activeItems.map((it) => it.aspect));
    for (const item of activeItems) {
      if (item.detection.box.angleDeg !== undefined) {
        item.isRotated = isPerpendicularAngle(item.detection.box.angleDeg, axis.angleDeg);
      } else {
        item.isRotated =
          item.aspect >= this.options.rotatedMinAspectRatio &&
          item.aspect >= medianAspect * this.options.rotatedRelativeAspectRatio;
      }
    }

    const activeMinSide = median(activeItems.map((it) => Math.min(it.w, it.h)));
    const activeMaxSide = median(activeItems.map((it) => Math.max(it.w, it.h)));

    // 隣接中心間距離から回転に頑健な基準ピッチ（1 枚分の並び幅）を推定
    const normalDistances: number[] = [];
    for (let i = 0; i < activeItems.length - 1; i++) {
      const curr = activeItems[i];
      const next = activeItems[i + 1];
      if (curr === undefined || next === undefined) {
        continue;
      }
      if (curr.isRotated || next.isRotated) {
        continue;
      }
      const ds = next.s - curr.s;
      if (ds >= 0.45 * activeMinSide && ds <= 1.55 * activeMinSide) {
        normalDistances.push(ds);
      }
    }

    const basePitch =
      normalDistances.length >= 2
        ? percentile(normalDistances, 0.35)
        : activeMinSide > 0
          ? activeMinSide
          : 0.05;

    for (const item of activeItems) {
      item.effWidth = item.isRotated
        ? Math.max(basePitch * 1.35, activeMaxSide * 0.92)
        : basePitch;
    }

    // Step 5: 局所ギャップによるブロック分割（加槓の上下重なりペアは強制結合）
    const clusters: TileCluster[] = [];
    const firstItem = activeItems[0];
    if (firstItem !== undefined) {
      let currentItems: IsoTile[] = [firstItem];
      let currentHasStack = false;

      for (let i = 1; i < activeItems.length; i++) {
        const prev = activeItems[i - 1];
        const curr = activeItems[i];
        if (prev === undefined || curr === undefined) {
          continue;
        }

        const stacked = isVerticalStackPair(prev, curr, basePitch, activeMaxSide);
        if (stacked) {
          currentItems.push(curr);
          currentHasStack = true;
          continue;
        }

        const ds = curr.s - prev.s;
        const gap = ds - 0.5 * (prev.effWidth + curr.effWidth);
        if (gap > this.options.groupGapRatio * basePitch) {
          clusters.push({ items: currentItems, hasVerticalStack: currentHasStack });
          currentItems = [curr];
          currentHasStack = false;
        } else {
          currentItems.push(curr);
        }
      }

      clusters.push({ items: currentItems, hasVerticalStack: currentHasStack });
    }

    // Step 6: 副露ブロックの抽出と門前ブロックの分離
    const melds: AnalyzedMeld[] = [];
    const closedClusters: TileCluster[] = [];

    for (const cluster of clusters) {
      const meld = classifyMeldCluster(
        cluster,
        activeItems.length,
        this.options.lowConfidenceThreshold,
        melds.length,
      );
      if (meld !== null) {
        melds.push(meld);
      } else {
        closedClusters.push(cluster);
      }
    }

    // Step 7: 門前右端ギャップからの和了牌分離
    let winTile: AnalyzedTile | null = null;
    let winTileUncertain = false;
    const closedTiles: AnalyzedTile[] = [];

    const allClosedIso = closedClusters.flatMap((c) => c.items);

    if (allClosedIso.length === 0) {
      winTile = null;
      winTileUncertain = true;
    } else if (
      closedClusters.length >= 2 &&
      (closedClusters[closedClusters.length - 1]?.items.length ?? 0) === 1
    ) {
      // 門前右端に単独 1 枚ブロックが分離されている → 確定和了牌
      const winIso = allClosedIso[allClosedIso.length - 1];
      const closedIso = allClosedIso.slice(0, -1);
      for (const it of closedIso) {
        closedTiles.push(toAnalyzedTile(it, this.options.lowConfidenceThreshold));
      }
      winTile =
        winIso !== undefined
          ? toAnalyzedTile(winIso, this.options.lowConfidenceThreshold)
          : null;
      winTileUncertain = false;
    } else {
      // 末尾ブロックが 2 枚以上（または 1 枚のみ）の場合、ブロック内末尾ギャップで判定
      const lastCluster = closedClusters[closedClusters.length - 1];
      const lastItems = lastCluster?.items ?? [];
      let clearRightGap = false;

      if (lastItems.length >= 2) {
        const gaps: number[] = [];
        for (let i = 0; i < lastItems.length - 1; i++) {
          const a = lastItems[i];
          const b = lastItems[i + 1];
          if (a !== undefined && b !== undefined) {
            gaps.push(b.s - a.s - 0.5 * (a.effWidth + b.effWidth));
          }
        }
        const lastGap = gaps[gaps.length - 1] ?? 0;
        const otherGaps = gaps.slice(0, -1);
        const medianOtherGap = otherGaps.length > 0 ? median(otherGaps) : 0;

        if (
          lastGap >= this.options.winTileGapRatio * basePitch &&
          lastGap >= medianOtherGap + 0.15 * basePitch
        ) {
          clearRightGap = true;
        }
      }

      const winIso = allClosedIso[allClosedIso.length - 1];
      const closedIso = allClosedIso.slice(0, -1);
      for (const it of closedIso) {
        closedTiles.push(toAnalyzedTile(it, this.options.lowConfidenceThreshold));
      }
      winTile =
        winIso !== undefined
          ? toAnalyzedTile(winIso, this.options.lowConfidenceThreshold)
          : null;
      winTileUncertain = !clearRightGap;
    }

    // Step 8: 4 種警告フラグの生成（SPEC v1.1 §3.2 準拠）
    const warnings: LayoutWarning[] = [];

    const allAnalyzed: AnalyzedTile[] = [
      ...closedTiles,
      ...(winTile !== null ? [winTile] : []),
      ...melds.flatMap((m) => m.tiles),
    ];

    const lowConfIds = allAnalyzed
      .filter((t) => t.isLowConfidence)
      .map((t) => t.id);

    if (lowConfIds.length > 0) {
      warnings.push({
        code: 'LOW_CONFIDENCE_TILES',
        message: '赤い枠の牌は自信がありません。合っているか確認してください',
        affectedIds: lowConfIds,
      });
    }

    const closedAndWinCount = closedTiles.length + (winTile !== null ? 1 : 0);
    const expectedClosedAndWinCount = Math.max(0, 14 - melds.length * 3);
    const effectiveTotal = closedAndWinCount + melds.length * 3;

    if (closedAndWinCount !== expectedClosedAndWinCount || effectiveTotal !== 14) {
      const diff = expectedClosedAndWinCount - closedAndWinCount;
      const message =
        diff > 0
          ? `牌が ${effectiveTotal} 枚しか見つかりませんでした（あと ${diff} 枚追加してください）`
          : `牌が ${effectiveTotal} 枚見つかりました（不要な牌を ${Math.abs(diff)} 枚削除してください）`;
      warnings.push({
        code: 'TILE_COUNT_MISMATCH',
        message,
      });
    }

    if (winTileUncertain) {
      warnings.push({
        code: 'WIN_TILE_UNCERTAIN',
        message: '最後にあがった牌（ツモ・ロンした牌）をタップして選んでください',
        ...(winTile !== null ? { affectedIds: [winTile.id] } : {}),
      });
    }

    const ambiguousMeldIds = melds.filter((m) => m.ambiguous).map((m) => m.id);
    if (ambiguousMeldIds.length > 0) {
      warnings.push({
        code: 'AMBIGUOUS_MELD',
        message: '鳴いた牌（ポン・チー・カン）の組み合わせを確認してください',
        affectedIds: ambiguousMeldIds,
      });
    }

    return {
      closedTiles,
      winTile,
      melds,
      warnings,
      outlierDetections: finalOutliers,
      closedAndWinCount,
      expectedClosedAndWinCount,
    };
  }
}
