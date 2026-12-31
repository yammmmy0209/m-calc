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

/** 推論後処理パラメータ */
export interface PostprocessConfig {
  readonly defaultConfidenceThreshold: number;
  readonly defaultIouThreshold: number;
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
  readonly sizeBytes?: number;
  readonly inputName?: string;
  readonly outputName?: string;
  readonly inputShape?: readonly number[];
  readonly outputShape?: readonly number[];
}

/** versions.json の正規化済み型定義 */
export interface ModelVersionsConfig {
  readonly schemaVersion: string;
  readonly modelVersion: string;
  readonly baseModel: string;
  readonly preprocess: PreprocessConfig;
  readonly postprocess?: PostprocessConfig;
  readonly variants: Readonly<Record<'fp16' | 'fp32', ModelVariantMetadata>>;
  readonly attribution: DatasetAttribution;
}

/** versions.json 生データ（現行スキーマ・旧スキーマ両対応） */
export interface RawModelVariantJson {
  readonly file?: string;
  readonly filename?: string;
  readonly precision?: string;
  readonly recommendedBackend?: string;
  readonly sizeBytes?: number;
  readonly inputName?: string;
  readonly outputName?: string;
  readonly inputShape?: readonly number[];
  readonly outputShape?: readonly number[];
}

export interface RawVersionsJson {
  readonly schemaVersion?: string;
  readonly modelVersion: string;
  readonly baseModel?: string;
  readonly architecture?: string;
  readonly preprocess: {
    readonly inputWidth: number;
    readonly inputHeight: number;
    readonly letterboxPaddingColor?: readonly number[];
    readonly letterboxPadRGB?: readonly number[];
    readonly normalizeRange: readonly number[];
    readonly nmsInGraph?: boolean;
    readonly inputTensorName?: string;
    readonly outputTensorName?: string;
  };
  readonly postprocess?: {
    readonly nmsIncludedInGraph?: boolean;
    readonly defaultConfidenceThreshold?: number;
    readonly defaultIouThreshold?: number;
  };
  readonly variants: {
    readonly fp16: RawModelVariantJson;
    readonly fp32: RawModelVariantJson;
  };
  readonly attribution?: DatasetAttribution;
  readonly datasetAttribution?: {
    readonly name: string;
    readonly version: string | number;
    readonly author?: string;
    readonly url: string;
    readonly license: string;
    readonly licenseUrl?: string;
  };
}

/** labels.json 生データ（配列形式・ID辞書形式両対応） */
export type RawLabelsJson =
  | {
      readonly version?: string;
      readonly numClasses?: number;
      readonly labels: readonly string[];
      readonly datasetAliases?: Readonly<Record<string, string>>;
    }
  | Readonly<Record<string, string>>;

const DEFAULT_DATASET_ALIASES: Readonly<Record<string, ModelLabel>> = {
  '0b': 'back',
};

const DEFAULT_CC_BY_4_URL = 'https://creativecommons.org/licenses/by/4.0/';

function toRgbTuple(values: readonly number[] | undefined): [number, number, number] {
  if (values !== undefined && values.length >= 3) {
    return [values[0] ?? 114, values[1] ?? 114, values[2] ?? 114];
  }
  return [114, 114, 114];
}

function toRangeTuple(values: readonly number[] | undefined): [number, number] {
  if (values !== undefined && values.length >= 2) {
    return [values[0] ?? 0, values[1] ?? 1];
  }
  return [0, 1];
}

function parseVariantMetadata(
  raw: RawModelVariantJson,
  precision: 'fp16' | 'fp32',
  defaultBackend: 'webgpu' | 'wasm',
): ModelVariantMetadata {
  const filename = (raw.file ?? raw.filename ?? '').trim();
  if (filename.length === 0) {
    throw new Error(
      `versions.json の variants.${precision} にモデルファイル名（file / filename）が定義されていません。`,
    );
  }

  return {
    filename,
    precision,
    recommendedBackend:
      raw.recommendedBackend === 'webgpu' || raw.recommendedBackend === 'wasm'
        ? raw.recommendedBackend
        : defaultBackend,
    ...(raw.sizeBytes !== undefined ? { sizeBytes: raw.sizeBytes } : {}),
    ...(raw.inputName !== undefined ? { inputName: raw.inputName } : {}),
    ...(raw.outputName !== undefined ? { outputName: raw.outputName } : {}),
    ...(raw.inputShape !== undefined ? { inputShape: raw.inputShape } : {}),
    ...(raw.outputShape !== undefined ? { outputShape: raw.outputShape } : {}),
  };
}

function parseAttribution(raw: RawVersionsJson): DatasetAttribution {
  if (raw.attribution !== undefined) {
    return raw.attribution;
  }
  if (raw.datasetAttribution !== undefined) {
    const da = raw.datasetAttribution;
    const versionStr =
      typeof da.version === 'number'
        ? `v${da.version}`
        : da.version.startsWith('v')
          ? da.version
          : `v${da.version}`;
    const author =
      da.author ??
      (da.name.includes('/') ? (da.name.split('/')[0] ?? da.name) : da.name);
    const licenseUrl =
      da.licenseUrl ??
      (da.license.toUpperCase() === 'CC BY 4.0' ? DEFAULT_CC_BY_4_URL : da.url);
    return {
      datasetName: da.name,
      datasetVersion: versionStr,
      author,
      url: da.url,
      license: da.license,
      licenseUrl,
    };
  }
  throw new Error(
    'versions.json に attribution / datasetAttribution が定義されていません。',
  );
}

/**
 * labels.json（クラス ID 辞書形式または配列形式）を正規化して LabelsConfig を返す
 */
export function parseLabelsJson(
  raw: RawLabelsJson,
  fallbackVersion = '1.0.0',
): LabelsConfig {
  if ('labels' in raw && Array.isArray(raw.labels)) {
    const aliases: Record<string, ModelLabel> = {
      ...DEFAULT_DATASET_ALIASES,
      ...((raw.datasetAliases as Record<string, ModelLabel> | undefined) ?? {}),
    };
    const labels = raw.labels.map(
      (label) => (aliases[label] ?? label) as ModelLabel,
    );
    return {
      version: typeof raw.version === 'string' ? raw.version : fallbackVersion,
      numClasses:
        typeof raw.numClasses === 'number' ? raw.numClasses : labels.length,
      labels,
      datasetAliases: aliases,
    };
  }

  const entries = Object.entries(raw as Readonly<Record<string, string>>)
    .filter(([key]) => /^\d+$/.test(key))
    .sort(([a], [b]) => Number(a) - Number(b));

  const labels = entries.map(
    ([, label]) => (DEFAULT_DATASET_ALIASES[label] ?? label) as ModelLabel,
  );

  return {
    version: fallbackVersion,
    numClasses: labels.length,
    labels,
    datasetAliases: DEFAULT_DATASET_ALIASES,
  };
}

/**
 * versions.json（file / filename 等）を正規化して ModelVersionsConfig を返す
 */
export function parseVersionsJson(raw: RawVersionsJson): ModelVersionsConfig {
  const fp16 = parseVariantMetadata(raw.variants.fp16, 'fp16', 'webgpu');
  const fp32 = parseVariantMetadata(raw.variants.fp32, 'fp32', 'wasm');

  const inputTensorName =
    raw.preprocess.inputTensorName ??
    fp32.inputName ??
    fp16.inputName ??
    'images';
  const outputTensorName =
    raw.preprocess.outputTensorName ??
    fp32.outputName ??
    fp16.outputName ??
    'output0';

  const nmsInGraph =
    raw.preprocess.nmsInGraph ?? raw.postprocess?.nmsIncludedInGraph ?? false;

  const postprocess: PostprocessConfig | undefined =
    raw.postprocess !== undefined
      ? {
          defaultConfidenceThreshold:
            raw.postprocess.defaultConfidenceThreshold ?? 0.25,
          defaultIouThreshold: raw.postprocess.defaultIouThreshold ?? 0.45,
        }
      : undefined;

  return {
    schemaVersion: raw.schemaVersion ?? '1.0.0',
    modelVersion: raw.modelVersion,
    baseModel: raw.baseModel ?? raw.architecture ?? 'yolo11',
    preprocess: {
      inputWidth: raw.preprocess.inputWidth,
      inputHeight: raw.preprocess.inputHeight,
      letterboxPaddingColor: toRgbTuple(
        raw.preprocess.letterboxPaddingColor ?? raw.preprocess.letterboxPadRGB,
      ),
      normalizeRange: toRangeTuple(raw.preprocess.normalizeRange),
      nmsInGraph,
      inputTensorName,
      outputTensorName,
    },
    ...(postprocess !== undefined ? { postprocess } : {}),
    variants: {
      fp16,
      fp32,
    },
    attribution: parseAttribution(raw),
  };
}

/** モデルメタデータ全体（versions.json から動的読み込み） */
export const MODEL_VERSIONS: ModelVersionsConfig = parseVersionsJson(
  versionsJson as RawVersionsJson,
);

/** ラベル定義全体（labels.json から動的読み込み） */
export const LABELS_CONFIG: LabelsConfig = parseLabelsJson(
  labelsJson as RawLabelsJson,
  MODEL_VERSIONS.modelVersion,
);

/** クラス ID 順のラベル配列 */
export const MODEL_LABELS: readonly ModelLabel[] = LABELS_CONFIG.labels;

/** クラス数（majmaster/master-oez61 準拠 38 クラス） */
export const NUM_CLASSES: number = LABELS_CONFIG.numClasses;

/** データセット固有ラベルの正規化マップ（例: 0b → back） */
export const DATASET_LABEL_ALIASES: Readonly<Record<string, ModelLabel>> =
  LABELS_CONFIG.datasetAliases;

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
  if (
    !Number.isInteger(classId) ||
    classId < 0 ||
    classId >= MODEL_LABELS.length
  ) {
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
