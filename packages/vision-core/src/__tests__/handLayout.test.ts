import type { ModelLabel } from '@mahjong/model-assets';
import { describe, expect, it } from 'vitest';
import { DefaultHandLayoutAnalyzer } from '../handLayout.js';
import type { TileDetection } from '../types.js';

const ASPECT = 16 / 9;

interface SynthSpec {
  readonly label: ModelLabel;
  /** 等方座標系の中心 s（主軸方向） */
  readonly s: number;
  /** 等方座標系の垂直オフセット t */
  readonly t?: number;
  readonly rotated?: boolean;
  readonly confidence?: number;
}

/**
 * 任意の傾き角度（度）で等方配置から正規化 AABB 検出配列を生成するテストヘルパー
 */
function buildDetections(
  specs: readonly SynthSpec[],
  tiltDeg = 0,
  tileW = 0.08,
  tileH = 0.125,
): TileDetection[] {
  const rad = (tiltDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const originX = 0.15 * ASPECT;
  const originY = 0.5;

  return specs.map((spec, idx) => {
    const localW = spec.rotated ? tileH : tileW;
    const localH = spec.rotated ? tileW : tileH;
    const t = spec.t ?? 0;

    const cxIso = originX + spec.s * cos - t * sin;
    const cyIso = originY + spec.s * sin + t * cos;

    // 回転矩形の AABB 幅・高さ
    const aabbW = localW * Math.abs(cos) + localH * Math.abs(sin);
    const aabbH = localW * Math.abs(sin) + localH * Math.abs(cos);

    return {
      id: `t-${idx}`,
      label: spec.label,
      confidence: spec.confidence ?? 0.94,
      box: {
        x: (cxIso - aabbW / 2) / ASPECT,
        y: cyIso - aabbH / 2,
        width: aabbW / ASPECT,
        height: aabbH,
      },
    };
  });
}

describe('DefaultHandLayoutAnalyzer', () => {
  const analyzer = new DefaultHandLayoutAnalyzer();

  it('通常門前 14 枚（右端ギャップあり）を警告なしで正確に分離する', () => {
    const labels: ModelLabel[] = [
      '2m', '3m', '4m', '5m', '6m', '7m', '2p', '3p', '4p', '5s', '6s', '7s', '1z',
    ];
    const specs: SynthSpec[] = labels.map((label, i) => ({
      label,
      s: i * 0.082,
    }));
    // 和了牌をギャップ付きで右端に配置
    specs.push({ label: '1z', s: 13 * 0.082 + 0.05 });

    const result = analyzer.analyze(buildDetections(specs), ASPECT);
    expect(result.closedTiles.map((t) => t.tile)).toEqual(labels);
    expect(result.winTile?.tile).toBe('1z');
    expect(result.melds).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
  });

  it('斜め 20 度撮影・入力順シャッフルでも 2D PCA により左→右ソートと和了牌分離が正確に行われる', () => {
    const labels: ModelLabel[] = [
      '1m', '2m', '3m', '4p', '5p', '6p', '7s', '8s', '9s', '2s', '3s', '4s', '5z',
    ];
    const specs: SynthSpec[] = labels.map((label, i) => ({
      label,
      s: i * 0.082,
    }));
    specs.push({ label: '5z', s: 13 * 0.082 + 0.055 });

    const dets = buildDetections(specs, 20);
    // 意図的に逆順・バラバラにシャッフル
    const shuffled = [...dets].reverse();

    const result = analyzer.analyze(shuffled, ASPECT);
    expect(result.closedTiles.map((t) => t.tile)).toEqual(labels);
    expect(result.winTile?.tile).toBe('5z');
    expect(result.warnings).toHaveLength(0);
  });

  it('チー・ポン・明槓・加槓・暗槓（背面牌 back 補完含む）を正確に抽出する', () => {
    // 1) チー + ポン（門前 7 + 和了 1 + チー 3 + ポン 3 = 14 枚）
    const closed7: ModelLabel[] = ['2m', '3m', '4m', '5p', '6p', '7p', '9s'];
    let cursor = 0;
    const specs1: SynthSpec[] = [];
    for (const label of closed7) {
      specs1.push({ label, s: cursor });
      cursor += 0.082;
    }
    // 和了牌（ギャップあり）
    cursor += 0.045;
    specs1.push({ label: '9s', s: cursor });
    cursor += 0.16; // 副露への大ギャップ

    // チー: 横倒し 3s + 4s + 5s
    specs1.push({ label: '3s', s: cursor, rotated: true });
    cursor += 0.105;
    specs1.push({ label: '4s', s: cursor });
    cursor += 0.082;
    specs1.push({ label: '5s', s: cursor });
    cursor += 0.16;

    // ポン: 7z + 横倒し 7z + 7z
    specs1.push({ label: '7z', s: cursor });
    cursor += 0.105;
    specs1.push({ label: '7z', s: cursor, rotated: true });
    cursor += 0.105;
    specs1.push({ label: '7z', s: cursor });

    const res1 = analyzer.analyze(buildDetections(specs1), ASPECT);
    expect(res1.closedTiles).toHaveLength(7);
    expect(res1.winTile?.tile).toBe('9s');
    expect(res1.melds.map((m) => m.type)).toEqual(['chi', 'pon']);
    expect(res1.warnings).toHaveLength(0);

    // 2) 明槓 + 暗槓（門前 7 + 和了 1 + 明槓 4 + 暗槓 4 = 16 枚）
    cursor = 0;
    const specs2: SynthSpec[] = [];
    for (const label of closed7) {
      specs2.push({ label, s: cursor });
      cursor += 0.082;
    }
    cursor += 0.045;
    specs2.push({ label: '9s', s: cursor });
    cursor += 0.16;

    // 明槓: 横倒し 1z + 1z + 1z + 1z
    specs2.push({ label: '1z', s: cursor, rotated: true });
    cursor += 0.105;
    specs2.push({ label: '1z', s: cursor });
    cursor += 0.082;
    specs2.push({ label: '1z', s: cursor });
    cursor += 0.082;
    specs2.push({ label: '1z', s: cursor });
    cursor += 0.16;

    // 暗槓: back + 6z + 6z + back
    specs2.push({ label: 'back', s: cursor });
    cursor += 0.082;
    specs2.push({ label: '6z', s: cursor });
    cursor += 0.082;
    specs2.push({ label: '6z', s: cursor });
    cursor += 0.082;
    specs2.push({ label: 'back', s: cursor });

    const res2 = analyzer.analyze(buildDetections(specs2), ASPECT);
    expect(res2.melds.map((m) => m.type)).toEqual(['minkan', 'ankan']);
    // 暗槓の背面牌 back は表向き牌 6z で補完される
    expect(res2.melds[1]?.tiles.map((t) => t.tile)).toEqual(['6z', '6z', '6z', '6z']);
    expect(res2.melds[1]?.tiles[0]?.rawLabel).toBe('back');
    expect(res2.warnings).toHaveLength(0);

    // 3) 加槓（上下重なり横倒し牌）
    cursor = 0;
    const specs3: SynthSpec[] = [];
    const closed10: ModelLabel[] = [
      '1m', '2m', '3m', '4m', '5m', '6m', '2p', '3p', '4p', '5z',
    ];
    for (const label of closed10) {
      specs3.push({ label, s: cursor });
      cursor += 0.082;
    }
    cursor += 0.045;
    specs3.push({ label: '5z', s: cursor });
    cursor += 0.16;

    // 加槓: 8s + 横倒し 8s(下) + 横倒し 8s(上重ね) + 8s
    specs3.push({ label: '8s', s: cursor });
    cursor += 0.105;
    specs3.push({ label: '8s', s: cursor, rotated: true, t: 0.02 });
    specs3.push({ label: '8s', s: cursor + 0.005, rotated: true, t: -0.065 });
    cursor += 0.105;
    specs3.push({ label: '8s', s: cursor });

    const res3 = analyzer.analyze(buildDetections(specs3), ASPECT);
    expect(res3.melds).toHaveLength(1);
    expect(res3.melds[0]?.type).toBe('kakan');
    expect(res3.melds[0]?.tiles).toHaveLength(4);
    expect(res3.warnings).toHaveLength(0);
  });

  it('和了牌の隙間がないベタ並び 14 枚では右端を暫定和了牌とし WIN_TILE_UNCERTAIN を返す', () => {
    const labels: ModelLabel[] = [
      '1m', '2m', '3m', '4p', '5p', '6p', '7s', '8s', '9s', '2s', '3s', '4s', '7z', '7z',
    ];
    const specs: SynthSpec[] = labels.map((label, i) => ({
      label,
      s: i * 0.082,
    }));

    const result = analyzer.analyze(buildDetections(specs), ASPECT);
    expect(result.closedTiles).toHaveLength(13);
    expect(result.winTile?.tile).toBe('7z');
    expect(result.warnings.map((w) => w.code)).toContain('WIN_TILE_UNCERTAIN');
  });

  it('背景の捨て牌ノイズ（垂直方向に大きく外れた牌）を除外して手牌 14 枚を解析する', () => {
    const labels: ModelLabel[] = [
      '2m', '3m', '4m', '5m', '6m', '7m', '2p', '3p', '4p', '5s', '6s', '7s', '1z',
    ];
    const specs: SynthSpec[] = labels.map((label, i) => ({
      label,
      s: i * 0.082,
    }));
    specs.push({ label: '1z', s: 13 * 0.082 + 0.05 });

    // 上方に離れた捨て牌ノイズ 3 枚を追加
    specs.push({ label: '9m', s: 0.2, t: -0.32 });
    specs.push({ label: '4z', s: 0.3, t: -0.34 });
    specs.push({ label: '1p', s: 0.4, t: -0.31 });

    const result = analyzer.analyze(buildDetections(specs), ASPECT);
    expect(result.outlierDetections).toHaveLength(3);
    expect(result.closedTiles).toHaveLength(13);
    expect(result.winTile?.tile).toBe('1z');
    expect(result.warnings).toHaveLength(0);
  });

  it('低信頼度・枚数不足・曖昧な鳴きの警告フラグを正しく返す', () => {
    const specs: SynthSpec[] = [
      { label: '2m', s: 0 },
      { label: '3m', s: 0.082 },
      { label: '4m', s: 0.164, confidence: 0.48 }, // 低信頼度
      { label: '5p', s: 0.246 },
      { label: '6p', s: 0.328 },
      { label: '7p', s: 0.41 },
      { label: '1z', s: 0.492 }, // 門前 7 枚（副露 1 組なら 11 枚期待なので不足）
      // 曖昧な鳴き（横倒しありだが順子でも刻子でもない 3 枚）
      { label: '1s', s: 0.72, rotated: true },
      { label: '3s', s: 0.825 },
      { label: '7s', s: 0.907 },
    ];

    const result = analyzer.analyze(buildDetections(specs), ASPECT);
    const codes = result.warnings.map((w) => w.code);
    expect(codes).toContain('LOW_CONFIDENCE_TILES');
    expect(codes).toContain('TILE_COUNT_MISMATCH');
    expect(codes).toContain('WIN_TILE_UNCERTAIN');
    expect(codes).toContain('AMBIGUOUS_MELD');
  });
});
