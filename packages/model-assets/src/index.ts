import labelsJson from '../labels.json';
import versionsJson from '../versions.json';

/**
 * 物体検出モデルが扱う 38 クラスのラベル型
 * 数牌 27 種 + 赤ドラ 3 種 + 字牌 7 種 + 背面牌 back
 */
export type ModelLabel =
  | '1m'
  | '2m'
  | '3m'
  | '4m'
  | '5m'
  | '6m'
  | '7m'
  | '8m'
  | '9m'
  | '1p'
  | '2p'
  | '3p'
  | '4p'
  | '5p'
  | '6p'
  | '7p'
  | '8p'
  | '9p'
  | '1s'
  | '2s'
  | '3s'
  | '4s'
  | '5s'
  | '6s'
  | '7s'
  | '8s'
  | '9s'
  | '0m'
  | '0p'
  | '0s'
  | '1z'
  | '2z'
  | '3z'
  | '4z'
  | '5z'
  | '6z'
  | '7z'
  | 'back';

/** labels.json の型定義 */
export interface LabelsConfig {
  readonly version: string;
  readonly numClasses: number;
  readonly labels: readonly ModelLabel[];
  readonly datasetAliases: Readonly<Record<string, ModelLabel>>;
}

/** 推論前処理・入出力テンソルパラメータ */
export interface PreprocessConfig {
  readonly inputWidth: number;
  readonly inputHeight: number;
  readonly letterboxPaddingColor: readonly [number, number, number];
  readonly normalizeRange: readonly [number, number];
  readonly nmsInGraph: boolean;
  readonly inputTensorName: string;
  readonly outputTensorName: string;
}

/** データセット帰属情報（CC BY 4.0） */
export interface DatasetAttribution {
  readonly datasetName: string;
  readonly datasetVersion: string;
  readonly author: string;
  readonly url: string;
  readonly license: string;
  readonly licenseUrl: string;
}

/** モデルバリアント（FP16 / FP32）メタデータ */
export interface ModelVariantMetadata {
  readonly filename: string;
  readonly precision: 'fp16' | 'fp32';
  readonly recommendedBackend: 'webgpu' | 'wasm';
}

/** versions.json の型定義 */
export interface ModelVersionsConfig {
  readonly schemaVersion: string;
  readonly modelVersion: string;
  readonly baseModel: string;
  readonly preprocess: PreprocessConfig;
  readonly variants: Readonly<Record<'fp16' | 'fp32', ModelVariantMetadata>>;
  readonly attribution: DatasetAttribution;
}

/** クラス数（majmaster/master-oez61 準拠 38 クラス） */
export const NUM_CLASSES = 38;

/** クラス ID 順のラベル配列 */
export const MODEL_LABELS: readonly ModelLabel[] = labelsJson.labels as ModelLabel[];

/** データセット固有ラベルの正規化マップ（例: 0b → back） */
export const DATASET_LABEL_ALIASES: Readonly<Record<string, ModelLabel>> =
  labelsJson.datasetAliases as Record<string, ModelLabel>;

/** ラベル定義全体 */
export const LABELS_CONFIG: LabelsConfig = {
  version: labelsJson.version,
  numClasses: labelsJson.numClasses,
  labels: MODEL_LABELS,
  datasetAliases: DATASET_LABEL_ALIASES,
};

/** モデルメタデータ全体 */
export const MODEL_VERSIONS: ModelVersionsConfig = {
  schemaVersion: versionsJson.schemaVersion,
  modelVersion: versionsJson.modelVersion,
  baseModel: versionsJson.baseModel,
  preprocess: {
    inputWidth: versionsJson.preprocess.inputWidth,
    inputHeight: versionsJson.preprocess.inputHeight,
    letterboxPaddingColor: versionsJson.preprocess.letterboxPaddingColor as [
      number,
      number,
      number,
    ],
    normalizeRange: versionsJson.preprocess.normalizeRange as [number, number],
    nmsInGraph: versionsJson.preprocess.nmsInGraph,
    inputTensorName: versionsJson.preprocess.inputTensorName,
    outputTensorName: versionsJson.preprocess.outputTensorName,
  },
  variants: {
    fp16: {
      filename: versionsJson.variants.fp16.filename,
      precision: versionsJson.variants.fp16.precision as 'fp16',
      recommendedBackend: versionsJson.variants.fp16.recommendedBackend as 'webgpu',
    },
    fp32: {
      filename: versionsJson.variants.fp32.filename,
      precision: versionsJson.variants.fp32.precision as 'fp32',
      recommendedBackend: versionsJson.variants.fp32.recommendedBackend as 'wasm',
    },
  },
  attribution: versionsJson.attribution,
};

const MODEL_LABEL_SET: ReadonlySet<string> = new Set(MODEL_LABELS);
const LABEL_TO_CLASS_ID: ReadonlyMap<ModelLabel, number> = new Map(
  MODEL_LABELS.map((label, index) => [label, index]),
);

/**
 * 文字列が有効な ModelLabel かどうか判定する型ガード
 */
export function isModelLabel(value: string): value is ModelLabel {
  return MODEL_LABEL_SET.has(value);
}

/**
 * データセット上の生ラベルを正規化して ModelLabel へ変換する（未知ラベルは null）
 */
export function normalizeDatasetLabel(raw: string): ModelLabel | null {
  if (isModelLabel(raw)) {
    return raw;
  }
  const aliased = DATASET_LABEL_ALIASES[raw];
  if (aliased !== undefined) {
    return aliased;
  }
  return null;
}

/**
 * クラス ID から ModelLabel を取得する
 */
export function getLabelByClassId(classId: number): ModelLabel | undefined {
  if (!Number.isInteger(classId) || classId < 0 || classId >= MODEL_LABELS.length) {
    return undefined;
  }
  return MODEL_LABELS[classId];
}

/**
 * ModelLabel からクラス ID を取得する
 */
export function getClassIdByLabel(label: ModelLabel): number {
  const id = LABEL_TO_CLASS_ID.get(label);
  return id ?? -1;
}
