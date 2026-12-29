import { describe, expect, it } from 'vitest';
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
} from './index.js';

describe('@mahjong/model-assets', () => {
  it('majmaster/master-oez61 準拠の 38 クラスが重複なく定義されている', () => {
    expect(NUM_CLASSES).toBe(38);
    expect(LABELS_CONFIG.numClasses).toBe(38);
    expect(MODEL_LABELS).toHaveLength(38);
    expect(new Set(MODEL_LABELS).size).toBe(38);

    const expected: string[] = [
      '1m', '2m', '3m', '4m', '5m', '6m', '7m', '8m', '9m',
      '1p', '2p', '3p', '4p', '5p', '6p', '7p', '8p', '9p',
      '1s', '2s', '3s', '4s', '5s', '6s', '7s', '8s', '9s',
      '0m', '0p', '0s',
      '1z', '2z', '3z', '4z', '5z', '6z', '7z',
      'back',
    ];
    expect(MODEL_LABELS).toEqual(expected);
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

  it('クラス ID とラベルの相互変換ができる', () => {
    expect(getLabelByClassId(0)).toBe('1m');
    expect(getLabelByClassId(37)).toBe('back');
    expect(getLabelByClassId(-1)).toBeUndefined();
    expect(getLabelByClassId(38)).toBeUndefined();
    expect(getLabelByClassId(1.5)).toBeUndefined();

    expect(getClassIdByLabel('1m')).toBe(0);
    expect(getClassIdByLabel('0m')).toBe(27);
    expect(getClassIdByLabel('1z')).toBe(30);
    expect(getClassIdByLabel('back')).toBe(37);
  });

  it('versions.json に前処理パラメータと CC BY 4.0 帰属情報が含まれる', () => {
    expect(MODEL_VERSIONS.baseModel).toBe('YOLO11n');
    expect(MODEL_VERSIONS.preprocess.inputWidth).toBe(640);
    expect(MODEL_VERSIONS.preprocess.inputHeight).toBe(640);
    expect(MODEL_VERSIONS.preprocess.letterboxPaddingColor).toEqual([114, 114, 114]);
    expect(MODEL_VERSIONS.preprocess.normalizeRange).toEqual([0, 1]);
    expect(MODEL_VERSIONS.preprocess.nmsInGraph).toBe(false);
    expect(MODEL_VERSIONS.preprocess.inputTensorName).toBe('images');
    expect(MODEL_VERSIONS.preprocess.outputTensorName).toBe('output0');

    expect(MODEL_VERSIONS.variants.fp16.filename).toBe('mahjong-yolo11n-fp16.onnx');
    expect(MODEL_VERSIONS.variants.fp32.filename).toBe('mahjong-yolo11n-fp32.onnx');

    expect(MODEL_VERSIONS.attribution.datasetName).toBe('majmaster/master-oez61');
    expect(MODEL_VERSIONS.attribution.datasetVersion).toBe('v7');
    expect(MODEL_VERSIONS.attribution.author).toBe('majmaster');
    expect(MODEL_VERSIONS.attribution.url).toBe('https://universe.roboflow.com/majmaster/master-oez61');
    expect(MODEL_VERSIONS.attribution.license).toBe('CC BY 4.0');
  });
});
