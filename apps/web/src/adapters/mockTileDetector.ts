import type { ModelLabel } from '@mahjong/model-assets';
import type {
  DetectionResult,
  TileCandidate,
  TileDetection,
} from '@mahjong/vision-core';
import type {
  CapturedImage,
  MockScenarioId,
  MockScenarioInfo,
  WebTileDetector,
} from './detectorTypes.js';

/** M2 検証・デモ用の 4 シナリオ一覧 */
export const MOCK_SCENARIOS: readonly MockScenarioInfo[] = [
  {
    id: 'normal_closed',
    title: '通常門前（平和・三色同順）',
    badge: '正常認識',
    description: '門前 13 枚＋あがり牌 1 枚（1萬入り）。ドラ表示牌 9萬 → 実ドラ 1萬 の確認に最適。',
  },
  {
    id: 'melds_ankan',
    title: '鳴き・暗槓あり（ポン＋暗槓）',
    badge: '副露＋暗槓',
    description: '中のポン（横倒し牌）と發の暗槓（両端うら牌 back）を自動分離します。',
  },
  {
    id: 'low_conf_uncertain',
    title: '低信頼度・あがり牌不明',
    badge: '警告リカバリー',
    description: '赤枠の上位候補ピッカー修正と、隙間なし 14 枚からのあがり牌 1 タップ選択を確認できます。',
  },
  {
    id: 'missing_tiles',
    title: '枚数不足・低信頼度・曖昧な鳴き',
    badge: '複数警告',
    description: '牌が不足している状態から「＋ 牌を追加」や赤枠修正・鳴き確認を試せます。',
  },
];

interface MockTileSpec {
  readonly label: ModelLabel;
  readonly s: number;
  readonly t?: number;
  readonly rotated?: boolean;
  readonly confidence?: number;
  readonly candidates?: readonly TileCandidate[];
}

const ASPECT_16_9 = 16 / 9;

function buildMockDetections(specs: readonly MockTileSpec[]): TileDetection[] {
  const tileW = 0.072;
  const tileH = 0.125;
  const originX = 0.08 * ASPECT_16_9;
  const originY = 0.54;

  return specs.map((spec, idx) => {
    const w = spec.rotated ? tileH : tileW;
    const h = spec.rotated ? tileW : tileH;
    const cxIso = originX + spec.s;
    const cyIso = originY + (spec.t ?? 0);

    return {
      id: `mock-${idx}`,
      label: spec.label,
      confidence: spec.confidence ?? 0.94,
      box: {
        x: Math.max(0.01, Math.min(0.95, (cxIso - w / 2) / ASPECT_16_9)),
        y: Math.max(0.05, Math.min(0.85, cyIso - h / 2)),
        width: w / ASPECT_16_9,
        height: h,
      },
      ...(spec.candidates !== undefined ? { candidates: spec.candidates } : {}),
    };
  });
}

function getScenarioSpecs(scenario: MockScenarioId): readonly MockTileSpec[] {
  switch (scenario) {
    case 'normal_closed': {
      // 1m 2m 3m / 1p 2p 3p / 1s 2s 3s / 5p 6p / 8s 8s + あがり牌 7p（両面待ち）
      // どの場況でも平和・三色同順が成立し、1m 入りなのでドラ表示牌 9m → 実ドラ 1m が即反映される
      const closed: ModelLabel[] = [
        '1m', '2m', '3m', '1p', '2p', '3p', '1s', '2s', '3s', '5p', '6p', '8s', '8s',
      ];
      const specs: MockTileSpec[] = closed.map((label, i) => ({
        label,
        s: i * 0.076,
      }));
      specs.push({ label: '7p', s: 13 * 0.076 + 0.055 });
      return specs;
    }

    case 'melds_ankan': {
      // 門前 7 枚 + あがり牌 1 枚 + ポン(中) + 暗槓(發: back 6z 6z back)
      const closed: ModelLabel[] = ['2m', '3m', '4m', '5p', '6p', '7p', '3s'];
      const specs: MockTileSpec[] = [];
      let cursor = 0;
      for (const label of closed) {
        specs.push({ label, s: cursor });
        cursor += 0.076;
      }
      // あがり牌 3s（ギャップあり）
      cursor += 0.045;
      specs.push({ label: '3s', s: cursor });
      cursor += 0.145;

      // ポン: 7z + 横倒し 7z + 7z
      specs.push({ label: '7z', s: cursor });
      cursor += 0.102;
      specs.push({ label: '7z', s: cursor, rotated: true });
      cursor += 0.102;
      specs.push({ label: '7z', s: cursor });
      cursor += 0.145;

      // 暗槓: back + 6z + 6z + back
      specs.push({ label: 'back', s: cursor });
      cursor += 0.076;
      specs.push({ label: '6z', s: cursor });
      cursor += 0.076;
      specs.push({ label: '6z', s: cursor });
      cursor += 0.076;
      specs.push({ label: 'back', s: cursor });
      return specs;
    }

    case 'low_conf_uncertain': {
      // 14 枚隙間なし（あがり牌不明）＋ 低信頼度 2 枚（上位 3 候補付き）
      const items: {
        label: ModelLabel;
        confidence?: number;
        candidates?: TileCandidate[];
      }[] = [
        { label: '2m' },
        { label: '3m' },
        { label: '4m' },
        {
          label: '4p',
          confidence: 0.49,
          candidates: [
            { label: '4p', confidence: 0.49 },
            { label: '5p', confidence: 0.31 },
            { label: '0p', confidence: 0.14 },
          ],
        },
        { label: '5p' },
        { label: '6p' },
        { label: '3s' },
        { label: '4s' },
        { label: '5s' },
        { label: '6s' },
        {
          label: '7s',
          confidence: 0.53,
          candidates: [
            { label: '7s', confidence: 0.53 },
            { label: '8s', confidence: 0.28 },
            { label: '6s', confidence: 0.15 },
          ],
        },
        { label: '8s' },
        { label: '2p' },
        { label: '2p' },
      ];

      return items.map((item, i) => ({
        label: item.label,
        s: i * 0.076,
        ...(item.confidence !== undefined ? { confidence: item.confidence } : {}),
        ...(item.candidates !== undefined ? { candidates: item.candidates } : {}),
      }));
    }

    case 'missing_tiles': {
      // 門前 9 枚 + 曖昧な鳴き 3 枚 = 12 枚（あと 2 枚不足）+ 低信頼度 1 枚
      const specs: MockTileSpec[] = [
        { label: '1m', s: 0 },
        { label: '2m', s: 0.076 },
        { label: '3m', s: 0.152 },
        {
          label: '5p',
          s: 0.228,
          confidence: 0.46,
          candidates: [
            { label: '5p', confidence: 0.46 },
            { label: '0p', confidence: 0.34 },
            { label: '6p', confidence: 0.12 },
          ],
        },
        { label: '6p', s: 0.304 },
        { label: '7p', s: 0.38 },
        { label: '2s', s: 0.456 },
        { label: '3s', s: 0.532 },
        { label: '4s', s: 0.608 },
        // 曖昧な鳴きブロック（横倒しありだが牌種が不一致 → 4 択確認メニュー発火）
        { label: '7z', s: 0.84, rotated: true },
        { label: '7z', s: 0.942 },
        {
          label: '5z',
          s: 1.018,
          confidence: 0.51,
          candidates: [
            { label: '7z', confidence: 0.51 },
            { label: '5z', confidence: 0.32 },
            { label: '6z', confidence: 0.11 },
          ],
        },
      ];
      return specs;
    }
  }
}

const LABEL_SHORT_TEXT: Readonly<Record<ModelLabel, string>> = {
  '1m': '一萬', '2m': '二萬', '3m': '三萬', '4m': '四萬', '5m': '五萬',
  '6m': '六萬', '7m': '七萬', '8m': '八萬', '9m': '九萬', '0m': '赤5萬',
  '1p': '1筒', '2p': '2筒', '3p': '3筒', '4p': '4筒', '5p': '5筒',
  '6p': '6筒', '7p': '7筒', '8p': '8筒', '9p': '9筒', '0p': '赤5筒',
  '1s': '1索', '2s': '2索', '3s': '3索', '4s': '4索', '5s': '5索',
  '6s': '6索', '7s': '7索', '8s': '8索', '9s': '9索', '0s': '赤5索',
  '1z': '東', '2z': '南', '3z': '西', '4z': '北',
  '5z': '白', '6z': '發', '7z': '中', back: '裏',
};

/**
 * モック撮影画像（元画像比較トグル用）の軽量 SVG Data URL を生成する
 */
export function createMockCapturedImage(scenario: MockScenarioId): CapturedImage {
  const width = 960;
  const height = 540;
  const dets = buildMockDetections(getScenarioSpecs(scenario));
  const info = MOCK_SCENARIOS.find((s) => s.id === scenario);

  const rects = dets
    .map((d) => {
      const rx = Math.round(d.box.x * width);
      const ry = Math.round(d.box.y * height);
      const rw = Math.round(d.box.width * width);
      const rh = Math.round(d.box.height * height);
      const isBack = d.label === 'back';
      const isLow = d.confidence < 0.65;
      const fill = isBack ? '#d97706' : '#fffdf7';
      const stroke = isLow ? '#ef4444' : '#334155';
      const textFill = d.label.endsWith('m') || d.label === '7z' || d.label.startsWith('0')
        ? '#b91c1c'
        : d.label.endsWith('s') || d.label === '6z'
          ? '#15803d'
          : isBack
            ? '#ffffff'
            : '#1e293b';

      return `<g>
        <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="${isLow ? 3 : 2}" />
        <text x="${rx + rw / 2}" y="${ry + rh / 2 + 5}" text-anchor="middle" font-size="14" font-weight="700" fill="${textFill}" font-family="sans-serif">${LABEL_SHORT_TEXT[d.label]}</text>
      </g>`;
    })
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">
    <rect width="${width}" height="${height}" fill="#14532d" />
    <rect x="20" y="20" width="${width - 40}" height="${height - 40}" rx="18" fill="#166534" stroke="#86efac" stroke-opacity="0.35" stroke-width="2" stroke-dasharray="10 8" />
    <text x="40" y="64" fill="#dcfce7" font-size="22" font-weight="700" font-family="sans-serif">モック撮影プレビュー：${info?.title ?? scenario}</text>
    <text x="40" y="94" fill="#bbf7d0" font-size="15" font-family="sans-serif">※M2 モックモード（実際のカメラ画像と置き換え可能な比較ビュー）</text>
    ${rects}
  </svg>`;

  return {
    dataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    width,
    height,
    aspectRatio: width / height,
    source: 'mock',
  };
}

/**
 * M2 開発・E2E 検証用のモック牌検出器
 */
export class MockTileDetector implements WebTileDetector {
  readonly name = 'MockTileDetector';
  readonly mode = 'mock' as const;
  private scenario: MockScenarioId;

  constructor(initialScenario: MockScenarioId = 'normal_closed') {
    this.scenario = initialScenario;
  }

  setMockScenario(scenario: MockScenarioId): void {
    this.scenario = scenario;
  }

  getMockScenario(): MockScenarioId {
    return this.scenario;
  }

  async detect(_image: CapturedImage): Promise<DetectionResult> {
    const start = performance.now();
    const detections = buildMockDetections(getScenarioSpecs(this.scenario));
    return {
      detections,
      imageAspectRatio: ASPECT_16_9,
      inferenceTimeMs: Math.max(1, Math.round(performance.now() - start)),
      backend: 'mock',
    };
  }
}
