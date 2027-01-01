import {
  MODEL_VERSIONS,
  type ModelVersionsConfig,
} from '@mahjong/model-assets';
import ortJsepWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url';
import type { DetectorMode } from './detectorTypes.js';
import {
  detectWebGpuSupport,
  getModelCacheName,
  selectModelVariant,
} from './onnxWebDetector.js';

/** バックグラウンドモデルキャッシュの進捗フェーズ */
export type ModelCachePhase =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'ready'
  | 'standby'
  | 'offline';

/** UI へ伝える控えめなモデル準備・オフライン状態 */
export interface ModelCacheState {
  readonly phase: ModelCachePhase;
  readonly progress: number;
  readonly cached: boolean;
  readonly backend: 'webgpu' | 'wasm';
  readonly variant: 'fp16' | 'fp32';
  readonly modelVersion: string;
  readonly message: string;
  readonly isOnline: boolean;
}

/** public/models/manifest.json の形式 */
export interface ModelManifest {
  readonly modelVersion: string;
  readonly modelsReady: boolean;
  readonly files: readonly string[];
}

export interface PrefetchModelOptions {
  readonly detectorMode: DetectorMode;
  readonly modelBaseUrl?: string;
  readonly versions?: ModelVersionsConfig;
  readonly onProgress?: (state: ModelCacheState) => void;
  readonly checkWebGpuSupport?: () => Promise<boolean>;
  readonly fetchImpl?: typeof fetch;
  readonly cacheStorage?: CacheStorage | null;
  readonly isOnline?: boolean;
  /** ONNX Runtime Web の WASM バイナリ URL（省略時はバンドル出力 URL） */
  readonly wasmAssetUrl?: string;
}

const MODEL_CACHE_PREFIX = 'mahjong-onnx-models-';
const LEGACY_WORKBOX_MODEL_CACHE = 'mahjong-onnx-runtime-models';
/** Workbox runtimeCaching（vite.config.ts）と共有する ORT WASM キャッシュ名 */
export const ORT_WASM_CACHE_NAME = 'mahjong-ort-wasm-assets';

function resolveDefaultModelBaseUrl(): string {
  const base =
    typeof import.meta !== 'undefined' &&
    import.meta.env !== undefined &&
    typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}models`;
}

/** 現在のオンライン状態を取得する（ブラウザ固有参照を adapters に隔離） */
export function getOnlineStatus(): boolean {
  if (typeof navigator === 'undefined') {
    return true;
  }
  return navigator.onLine !== false;
}

/** オンライン / オフライン切替イベントを購読する */
export function subscribeOnlineStatus(
  onChange: (isOnline: boolean) => void,
): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }
  const handleOnline = () => onChange(true);
  const handleOffline = () => onChange(false);
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  return () => {
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
  };
}

/**
 * versions.json の modelVersion と異なる古いモデルキャッシュを自動削除する
 */
export async function pruneOutdatedModelCaches(
  currentModelVersion: string = MODEL_VERSIONS.modelVersion,
  cacheStorage: CacheStorage | null = typeof caches !== 'undefined'
    ? caches
    : null,
): Promise<string[]> {
  if (cacheStorage === null) {
    return [];
  }
  const activeName = getModelCacheName(currentModelVersion);
  const deleted: string[] = [];
  try {
    const keys = await cacheStorage.keys();
    for (const key of keys) {
      if (
        (key.startsWith(MODEL_CACHE_PREFIX) && key !== activeName) ||
        key === LEGACY_WORKBOX_MODEL_CACHE
      ) {
        await cacheStorage.delete(key);
        deleted.push(key);
      }
    }
  } catch {
    // Cache API 制限時は安全に無視
  }
  return deleted;
}

/**
 * すべての ONNX モデルキャッシュを削除する（設定画面からの手動クリア用）
 */
export async function clearAllModelCaches(
  cacheStorage: CacheStorage | null = typeof caches !== 'undefined'
    ? caches
    : null,
): Promise<void> {
  if (cacheStorage === null) {
    return;
  }
  try {
    const keys = await cacheStorage.keys();
    for (const key of keys) {
      if (
        key.startsWith(MODEL_CACHE_PREFIX) ||
        key === LEGACY_WORKBOX_MODEL_CACHE ||
        key === ORT_WASM_CACHE_NAME
      ) {
        await cacheStorage.delete(key);
      }
    }
  } catch {
    // 安全に無視
  }
}

/**
 * 初回アクセス後に一度も撮影せずオフラインへ移行しても推論できるよう、
 * ONNX Runtime Web の WASM アセットを Workbox と同一の Cache API へ事前保存する。
 */
async function ensureOrtWasmCached(
  wasmUrl: string,
  fetchFn: typeof fetch,
  cacheStorage: CacheStorage | null,
  isOnline: boolean,
): Promise<boolean> {
  if (cacheStorage === null || wasmUrl.length === 0) {
    return false;
  }

  try {
    if (await cacheStorage.has(ORT_WASM_CACHE_NAME)) {
      const existingCache = await cacheStorage.open(ORT_WASM_CACHE_NAME);
      const cachedWasm = await existingCache.match(wasmUrl);
      if (cachedWasm !== undefined) {
        return true;
      }
    }
  } catch {
    return false;
  }

  if (!isOnline) {
    return false;
  }

  try {
    const res = await fetchFn(wasmUrl);
    if (!res.ok) {
      return false;
    }
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.toLowerCase().includes('text/html')) {
      return false;
    }
    const wasmBlob = await res.blob();
    if (wasmBlob.size < 8) {
      return false;
    }
    const headBytes = new Uint8Array(await wasmBlob.slice(0, 4).arrayBuffer());
    // HTML フォールバック（'<' = 0x3c）を除外し、有効なバイナリのみ保存する
    if (headBytes[0] === 0x3c) {
      return false;
    }

    const wasmCache = await cacheStorage.open(ORT_WASM_CACHE_NAME);
    await wasmCache.put(
      wasmUrl,
      new Response(wasmBlob, {
        status: 200,
        headers: {
          'content-type': 'application/wasm',
          'content-length': String(wasmBlob.size),
        },
      }),
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * 初回アクセス時に軽量 UI をブロックせず、バックグラウンドでモデル関連アセットを
 * versions.json の modelVersion に連動した Cache API へ取得・保存する。
 */
export async function prefetchModelAssetsInBackground(
  options: PrefetchModelOptions,
): Promise<ModelCacheState> {
  const versions = options.versions ?? MODEL_VERSIONS;
  const baseUrl = (options.modelBaseUrl ?? resolveDefaultModelBaseUrl()).replace(
    /\/+$/,
    '',
  );
  const fetchFn = options.fetchImpl ?? fetch;
  const cacheStorage =
    options.cacheStorage !== undefined
      ? options.cacheStorage
      : typeof caches !== 'undefined'
        ? caches
        : null;
  const isOnline = options.isOnline ?? getOnlineStatus();
  const wasmUrl = options.wasmAssetUrl ?? ortJsepWasmUrl;
  const checkWebGpu = options.checkWebGpuSupport ?? detectWebGpuSupport;

  const webgpuSupported = await checkWebGpu();
  const target = selectModelVariant(webgpuSupported, versions);
  const cacheName = getModelCacheName(versions.modelVersion);
  const modelUrl = `${baseUrl}/${target.filename}`;
  const manifestUrl = `${baseUrl}/manifest.json`;

  const emit = (state: ModelCacheState): ModelCacheState => {
    options.onProgress?.(state);
    return state;
  };

  emit({
    phase: 'checking',
    progress: 10,
    cached: false,
    backend: target.backend,
    variant: target.variantKey,
    modelVersion: versions.modelVersion,
    message: 'AI 準備状況を確認中...',
    isOnline,
  });

  // 古い modelVersion のキャッシュを整理
  await pruneOutdatedModelCaches(versions.modelVersion, cacheStorage);

  // 既に現バージョンのモデルがキャッシュ済みなら即時完了（オフラインでも OK）
  let cache: Cache | null = null;
  if (cacheStorage !== null) {
    try {
      cache = await cacheStorage.open(cacheName);
      const cachedModel = await cache.match(modelUrl);
      if (cachedModel !== undefined) {
        await ensureOrtWasmCached(wasmUrl, fetchFn, cacheStorage, isOnline);
        return emit({
          phase: 'ready',
          progress: 100,
          cached: true,
          backend: target.backend,
          variant: target.variantKey,
          modelVersion: versions.modelVersion,
          message: `AI モデル準備完了（${target.backend.toUpperCase()} / オフライン対応）`,
          isOnline,
        });
      }
    } catch {
      cache = null;
    }
  }

  // オフラインかつモデル未キャッシュの場合
  if (!isOnline) {
    return emit({
      phase: 'offline',
      progress: 100,
      cached: false,
      backend: target.backend,
      variant: target.variantKey,
      modelVersion: versions.modelVersion,
      message: 'オフライン動作中（手動入力で点数計算できます）',
      isOnline: false,
    });
  }

  // まず軽量な manifest.json を確認し、モデル未配置時の不要な 404 を防ぐ
  let manifest: ModelManifest | null = null;
  try {
    const manifestRes = await fetchFn(manifestUrl, { cache: 'no-cache' });
    if (manifestRes.ok) {
      const contentType = manifestRes.headers.get('content-type') ?? '';
      if (!contentType.toLowerCase().includes('text/html')) {
        if (cache !== null) {
          try {
            await cache.put(manifestUrl, manifestRes.clone());
          } catch {
            // キャッシュ保存不可環境でも処理続行
          }
        }
        manifest = (await manifestRes.json()) as ModelManifest;
      }
    }
  } catch {
    // ネットワーク一時失敗時は安全に待機状態へ
  }

  const modelFileAvailable =
    manifest !== null &&
    manifest.modelsReady === true &&
    manifest.files.includes(target.filename);

  if (!modelFileAvailable) {
    return emit({
      phase: 'standby',
      progress: 100,
      cached: false,
      backend: target.backend,
      variant: target.variantKey,
      modelVersion: versions.modelVersion,
      message:
        options.detectorMode === 'mock'
          ? 'オフライン動作対応（モック認識・手動計算 OK）'
          : 'AI モデル未配置（手動入力・オフライン計算に対応）',
      isOnline,
    });
  }

  // モデルファイルが配置されている場合、バックグラウンドで進捗付きストリーミング取得＆キャッシュ
  try {
    emit({
      phase: 'downloading',
      progress: 15,
      cached: false,
      backend: target.backend,
      variant: target.variantKey,
      modelVersion: versions.modelVersion,
      message: 'AI 準備中 15%...',
      isOnline,
    });

    const res = await fetchFn(modelUrl);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.toLowerCase().includes('text/html')) {
      throw new Error('HTML fallback');
    }

    const totalBytes = Number(res.headers.get('content-length') ?? 0);
    let modelBlob: Blob;
    let firstByte: number | undefined;

    if (res.body !== null && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      // iOS Safari メモリ対策：チャンクを巨大な単一 Uint8Array へ多重コピーせず Blob として保持する
      const chunks: BlobPart[] = [];
      let received = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        if (value !== undefined && value.byteLength > 0) {
          if (firstByte === undefined) {
            firstByte = value[0];
          }
          chunks.push(value as BlobPart);
          received += value.byteLength;
          const pct =
            totalBytes > 0
              ? Math.min(99, Math.max(15, Math.round((received / totalBytes) * 100)))
              : Math.min(95, 25 + chunks.length * 10);
          emit({
            phase: 'downloading',
            progress: pct,
            cached: false,
            backend: target.backend,
            variant: target.variantKey,
            modelVersion: versions.modelVersion,
            message: `AI 準備中 ${pct}%...`,
            isOnline,
          });
        }
      }

      modelBlob = new Blob(chunks, { type: 'application/octet-stream' });
      chunks.length = 0;
    } else {
      modelBlob = await res.blob();
      if (modelBlob.size > 0) {
        const headBuf = await modelBlob.slice(0, 1).arrayBuffer();
        firstByte = new Uint8Array(headBuf)[0];
      }
    }

    if (modelBlob.size < 64 || firstByte === 0x3c) {
      throw new Error('Invalid ONNX payload');
    }

    if (cache !== null) {
      const cacheable = new Response(modelBlob, {
        status: 200,
        headers: {
          'content-type': 'application/octet-stream',
          'content-length': String(modelBlob.size),
        },
      });
      await cache.put(modelUrl, cacheable);
    }

    emit({
      phase: 'downloading',
      progress: 99,
      cached: false,
      backend: target.backend,
      variant: target.variantKey,
      modelVersion: versions.modelVersion,
      message: 'AI 推論ランタイムを準備中...',
      isOnline,
    });
    await ensureOrtWasmCached(wasmUrl, fetchFn, cacheStorage, isOnline);

    return emit({
      phase: 'ready',
      progress: 100,
      cached: true,
      backend: target.backend,
      variant: target.variantKey,
      modelVersion: versions.modelVersion,
      message: `AI モデル準備完了（${target.backend.toUpperCase()} / オフライン対応）`,
      isOnline,
    });
  } catch {
    return emit({
      phase: 'standby',
      progress: 100,
      cached: false,
      backend: target.backend,
      variant: target.variantKey,
      modelVersion: versions.modelVersion,
      message: 'AI モデルの事前保存をスキップ（手動入力は利用できます）',
      isOnline,
    });
  }
}
