import { describe, expect, it } from 'vitest';
import labelsJson from '../labels.json';
import versionsJson from '../versions.json';
import {
  DATASET_LABEL_ALIASES,
  LABELS_CONFIG,
  MODEL_LABELS,
  MODEL_VERSIONS,
  NUM_CLASSES,
  getClassIdByLabel,
  getLabelByClassId,
  isModelLabel,
  normalizeDatasetLabel,
  parseLabelsJson,
  parseVersionsJson,
} from './index.js';

describe('@mahjong/model-assets', () => {
  it('majmaster/master-oez61 準拠の 38 クラスが labels.json の ID 順で重複なく読み込まれる', () => {
    expect(NUM_CLASSES).toBe(38);
    expect(LABELS_CONFIG.numClasses).toBe(38);
    expect(MODEL_LABELS).toHaveLength(38);
    expect(new Set(MODEL_LABELS).size).toBe(38);

    const standardTiles = new Set([
      '1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m',
      '1p', '2p', '3p', '4p', '5p', '6p', '7p', '8p', '9p',
      '1s', '2s', '3s', '4s', '5s', '6s', '7s', '8s', '9s',
      '0m', '0p', '0s',
      '1z', '2z', '3z', '4z', '5z', '6z', '7z',
      'back',
    ]);
    expect(new Set(MODEL_LABELS)).toEqual(standardTiles);

    // labels.json の各クラス ID と一致すること
    const rawMap = labelsJson as Record<string, string>;
    for (const [idStr, label] of Object.entries(rawMap)) {
      const id = Number(idStr);
      expect(getLabelByClassId(id)).toBe(label);
      expect(getClassIdByLabel(label as never)).toBe(id);
    }
  });

  it('0b を back へ正規化し未知ラベルは null を返す', () => {
    expect(DATASET_LABEL_ALIASES['0b']).toBe('back');
    expect(normalizeDatasetLabel('0b')).toBe('back');
    expect(normalizeDatasetLabel('back')).toBe('back');
    expect(normalizeDatasetLabel('0m')).toBe('0m');
    expect(normalizeDatasetLabel('unknown')).toBeNull();
    expect(isModelLabel('7z')).toBe(true);
    expect(isModelLabel('0b')).toBe(false);
  });

  it('クラス ID の範囲外・非整数は undefined を返す', () => {
    expect(getLabelByClassId(-1)).toBeUndefined();
    expect(getLabelByClassId(38)).toBeUndefined();
    expect(getLabelByClassId(1.5)).toBeUndefined();
  });

  it('versions.json からモデルファイル名・前処理パラメータ・CC BY 4.0 帰属情報を動的取得する', () => {
    expect(MODEL_VERSIONS.modelVersion).toBe(versionsJson.modelVersion);
    expect(MODEL_VERSIONS.baseModel).toBe(versionsJson.architecture);
    expect(MODEL_VERSIONS.preprocess.inputWidth).toBe(
      versionsJson.preprocess.inputWidth,
    );
    expect(MODEL_VERSIONS.preprocess.inputHeight).toBe(
      versionsJson.preprocess.inputHeight,
    );
    expect(MODEL_VERSIONS.preprocess.letterboxPaddingColor).toEqual(
      versionsJson.preprocess.letterboxPadRGB,
    );
    expect(MODEL_VERSIONS.preprocess.normalizeRange).toEqual(
      versionsJson.preprocess.normalizeRange,
    );
    expect(MODEL_VERSIONS.preprocess.nmsInGraph).toBe(
      versionsJson.postprocess.nmsIncludedInGraph,
    );
    expect(MODEL_VERSIONS.preprocess.inputTensorName).toBe(
      versionsJson.variants.fp32.inputName,
    );
    expect(MODEL_VERSIONS.preprocess.outputTensorName).toBe(
      versionsJson.variants.fp32.outputName,
    );

    // variants.*.file が動的に filename へ反映されること
    expect(MODEL_VERSIONS.variants.fp16.filename).toBe(
      versionsJson.variants.fp16.file,
    );
    expect(MODEL_VERSIONS.variants.fp32.filename).toBe(
      versionsJson.variants.fp32.file,
    );
    expect(MODEL_VERSIONS.postprocess?.defaultConfidenceThreshold).toBe(
      versionsJson.postprocess.defaultConfidenceThreshold,
    );
    expect(MODEL_VERSIONS.postprocess?.defaultIouThreshold).toBe(
      versionsJson.postprocess.defaultIouThreshold,
    );

    expect(MODEL_VERSIONS.attribution.datasetName).toBe(
      versionsJson.datasetAttribution.name,
    );
    expect(MODEL_VERSIONS.attribution.datasetVersion).toBe(
      `v${versionsJson.datasetAttribution.version}`,
    );
    expect(MODEL_VERSIONS.attribution.author).toBe('majmaster');
    expect(MODEL_VERSIONS.attribution.url).toBe(
      versionsJson.datasetAttribution.url,
    );
    expect(MODEL_VERSIONS.attribution.license).toBe(
      versionsJson.datasetAttribution.license,
    );
  });

  it('parseVersionsJson / parseLabelsJson が新旧スキーマの両方を正しく解釈できる', () => {
    const legacy = parseVersionsJson({
      schemaVersion: '1.0.0',
      modelVersion: '1.0.0',
      baseModel: 'YOLO11n',
      preprocess: {
        inputWidth: 640,
        inputHeight: 640,
        letterboxPaddingColor: [114, 114, 114],
        normalizeRange: [0, 1],
        nmsInGraph: false,
        inputTensorName: 'images',
        outputTensorName: 'output0',
      },
      variants: {
        fp16: {
          filename: 'custom-fp16.onnx',
          precision: 'fp16',
          recommendedBackend: 'webgpu',
        },
        fp32: {
          filename: 'custom-fp32.onnx',
          precision: 'fp32',
          recommendedBackend: 'wasm',
        },
      },
      attribution: {
        datasetName: 'majmaster/master-oez61',
        datasetVersion: 'v7',
        author: 'majmaster',
        url: 'https://universe.roboflow.com/majmaster/master-oez61',
        license: 'CC BY 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
      },
    });
    expect(legacy.variants.fp16.filename).toBe('custom-fp16.onnx');
    expect(legacy.variants.fp32.filename).toBe('custom-fp32.onnx');
    expect(legacy.preprocess.inputWidth).toBe(640);

    const parsedLegacyLabels = parseLabelsJson({
      version: '1.0.0',
      numClasses: 2,
      labels: ['1m', '0b'],
    });
    expect(parsedLegacyLabels.labels).toEqual(['1m', 'back']);
  });
});
