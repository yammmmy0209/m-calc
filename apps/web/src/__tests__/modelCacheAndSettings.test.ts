import {
  calculateScore,
  DEFAULT_RULE_CONFIG,
  type HandInput,
  type RoundContext,
  type RuleConfig,
} from '@mahjong/mahjong-core';
import { MODEL_VERSIONS } from '@mahjong/model-assets';
import { describe, expect, it } from 'vitest';
import {
  clearAllModelCaches,
  ORT_WASM_CACHE_NAME,
  prefetchModelAssetsInBackground,
  pruneOutdatedModelCaches,
  type ModelCacheState,
} from '../adapters/modelCacheAdapter.js';
import { getModelCacheName } from '../adapters/onnxWebDetector.js';
import { loadRuleConfig, saveRuleConfig } from '../adapters/storageAdapter.js';
import {
  SETTINGS_RULE_PRESETS,
  SOURCE_REPOSITORY,
} from '../components/SettingsModal.js';

/** テスト用インメモリ CacheStorage モック */
function createMemoryCacheStorage(): CacheStorage {
  const buckets = new Map<string, Map<string, Response>>();

  return {
    async keys() {
      return [...buckets.keys()];
    },
    async delete(cacheName: string) {
      return buckets.delete(cacheName);
    },
    async has(cacheName: string) {
      return buckets.has(cacheName);
    },
    async open(cacheName: string) {
      let bucket = buckets.get(cacheName);
      if (bucket === undefined) {
        bucket = new Map();
        buckets.set(cacheName, bucket);
      }
      const target = bucket;
      return {
        async match(request: RequestInfo | URL) {
          const key = typeof request === 'string' ? request : request.toString();
          const hit = target.get(key);
          return hit !== undefined ? hit.clone() : undefined;
        },
        async put(request: RequestInfo | URL, response: Response) {
          const key = typeof request === 'string' ? request : request.toString();
          target.set(key, response.clone());
        },
        async delete(request: RequestInfo | URL) {
          const key = typeof request === 'string' ? request : request.toString();
          return target.delete(key);
        },
        async add() {},
        async addAll() {},
        async keys() {
          return [];
        },
        async matchAll() {
          return [];
        },
      } as unknown as Cache;
    },
    async match() {
      return undefined;
    },
  };
}

describe('M4 バックグラウンドモデルキャッシュ＆詳細ローカルルール設定', () => {
  it('modelVersion 連動で古いキャッシュを整理し、モデル配置時は進捗付きで Cache API へ保存する', async () => {
    const cacheStorage = createMemoryCacheStorage();
    // 古いバージョンのキャッシュと旧 Workbox 重複キャッシュを作成しておく
    await cacheStorage.open('mahjong-onnx-models-0.0.1-old');
    await cacheStorage.open('mahjong-onnx-runtime-models');

    const progressLog: ModelCacheState[] = [];
    const targetFilename = MODEL_VERSIONS.variants.fp32.filename;
    const chunkA = new Uint8Array(64).fill(1);
    const chunkB = new Uint8Array(64).fill(2);

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/manifest.json')) {
        return new Response(
          JSON.stringify({
            modelVersion: MODEL_VERSIONS.modelVersion,
            modelsReady: true,
            files: [targetFilename],
          }),
          {
            status: 200,
            headers: { 'content-type': 'application/json' },
          },
        );
      }
      if (url.endsWith(`/${targetFilename}`)) {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(chunkA);
            controller.enqueue(chunkB);
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: {
            'content-type': 'application/octet-stream',
            'content-length': '128',
          },
        });
      }
      return new Response('Not Found', { status: 404 });
    };

    const result = await prefetchModelAssetsInBackground({
      detectorMode: 'onnx',
      modelBaseUrl: '/models',
      cacheStorage,
      checkWebGpuSupport: async () => false,
      fetchImpl: mockFetch,
      isOnline: true,
      onProgress: (state) => progressLog.push(state),
    });

    expect(result.phase).toBe('ready');
    expect(result.cached).toBe(true);
    expect(result.progress).toBe(100);
    expect(progressLog.some((s) => s.phase === 'downloading')).toBe(true);

    // 古いバージョンキャッシュは削除され、現行バージョンのみ残ること
    const keys = await cacheStorage.keys();
    expect(keys).toEqual([getModelCacheName(MODEL_VERSIONS.modelVersion)]);

    // 2 回目はネットワーク未接続（オフライン）でもキャッシュから即時 ready を返すこと
    const offlineSecond = await prefetchModelAssetsInBackground({
      detectorMode: 'onnx',
      modelBaseUrl: '/models',
      cacheStorage,
      checkWebGpuSupport: async () => false,
      isOnline: false,
    });
    expect(offlineSecond.phase).toBe('ready');
    expect(offlineSecond.cached).toBe(true);

    // 別バージョン指定で pruneOutdatedModelCaches が旧キャッシュを削除できること
    const removed = await pruneOutdatedModelCaches('2.0.0-next', cacheStorage);
    expect(removed).toContain(getModelCacheName(MODEL_VERSIONS.modelVersion));

    // clearAllModelCaches が現行キャッシュ・WASMキャッシュ・旧 Workbox キャッシュを一括削除できること
    await cacheStorage.open(getModelCacheName(MODEL_VERSIONS.modelVersion));
    await cacheStorage.open('mahjong-onnx-runtime-models');
    await cacheStorage.open(ORT_WASM_CACHE_NAME);
    await clearAllModelCaches(cacheStorage);
    expect(await cacheStorage.keys()).toEqual([]);
  });

  it('初回未推論でもバックグラウンドで ORT WASM バイナリを Workbox 共有キャッシュへ事前保存する', async () => {
    const cacheStorage = createMemoryCacheStorage();
    const targetFilename = MODEL_VERSIONS.variants.fp32.filename;
    const wasmUrl = '/assets/ort-wasm-simd-threaded.jsep-test.wasm';
    const wasmHeader = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
    const modelPayload = new Uint8Array(128).fill(7);
    let wasmFetchCount = 0;

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/manifest.json')) {
        return new Response(
          JSON.stringify({
            modelVersion: MODEL_VERSIONS.modelVersion,
            modelsReady: true,
            files: [targetFilename],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.endsWith(`/${targetFilename}`)) {
        return new Response(modelPayload, {
          status: 200,
          headers: { 'content-type': 'application/octet-stream' },
        });
      }
      if (url === wasmUrl) {
        wasmFetchCount += 1;
        return new Response(wasmHeader, {
          status: 200,
          headers: { 'content-type': 'application/wasm' },
        });
      }
      return new Response('Not Found', { status: 404 });
    };

    const first = await prefetchModelAssetsInBackground({
      detectorMode: 'onnx',
      modelBaseUrl: '/models',
      wasmAssetUrl: wasmUrl,
      cacheStorage,
      checkWebGpuSupport: async () => false,
      fetchImpl: mockFetch,
      isOnline: true,
    });
    expect(first.phase).toBe('ready');
    expect(wasmFetchCount).toBe(1);

    const wasmCache = await cacheStorage.open(ORT_WASM_CACHE_NAME);
    const cachedWasm = await wasmCache.match(wasmUrl);
    expect(cachedWasm).toBeDefined();

    // 2 回目（キャッシュ済み）では WASM を再ダウンロードしないこと
    const second = await prefetchModelAssetsInBackground({
      detectorMode: 'onnx',
      modelBaseUrl: '/models',
      wasmAssetUrl: wasmUrl,
      cacheStorage,
      checkWebGpuSupport: async () => false,
      fetchImpl: mockFetch,
      isOnline: true,
    });
    expect(second.phase).toBe('ready');
    expect(wasmFetchCount).toBe(1);
  });

  it('manifest.json が modelsReady=false の場合は 404 を起こさず安全に standby を返す', async () => {
    const cacheStorage = createMemoryCacheStorage();
    const requestedUrls: string[] = [];

    const state = await prefetchModelAssetsInBackground({
      detectorMode: 'mock',
      modelBaseUrl: '/models',
      cacheStorage,
      checkWebGpuSupport: async () => false,
      isOnline: true,
      fetchImpl: async (input) => {
        const url = typeof input === 'string' ? input : input.toString();
        requestedUrls.push(url);
        return new Response(
          JSON.stringify({
            modelVersion: MODEL_VERSIONS.modelVersion,
            modelsReady: false,
            files: [],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      },
    });

    expect(state.phase).toBe('standby');
    expect(requestedUrls).toEqual(['/models/manifest.json']);
  });

  it('切り上げ満貫 OFF→ON（7,700→8,000点）と連風牌雀頭 4符→2符が即座に計算結果へ反映される', () => {
    // 1) 30符4翻 子ロン: 平和(1) + 三色同順(2) + ドラ1(9m表示→1m) = 4翻 30符
    const kiriageHand: HandInput = {
      closedTiles: [
        '1m', '2m', '3m', '1p', '2p', '3p', '1s', '2s', '3s', '5p', '6p', '8s', '8s',
      ],
      melds: [],
      winTile: '7p',
      doraIndicators: ['9m'],
    };
    const childRon: RoundContext = {
      isDealer: false,
      winType: 'ron',
      roundWind: 'east',
      seatWind: 'south',
      riichi: 'none',
    };

    const offRes = calculateScore(kiriageHand, childRon, {
      ...DEFAULT_RULE_CONFIG,
      kiriageMangan: false,
    });
    const onRes = calculateScore(kiriageHand, childRon, {
      ...DEFAULT_RULE_CONFIG,
      kiriageMangan: true,
    });
    expect(offRes.ok && offRes.result.payment.ronPay).toBe(7700);
    expect(onRes.ok && onRes.result.payment.ronPay).toBe(8000);

    // 2) 東場東家の東雀頭（連風牌）: 門前ツモ 20符 + ツモ2符 + 東雀頭(4符 vs 2符) = 26→30符 vs 24→30符
    // ロンで差が出る手牌: 2m3m4m 5p6p7p 2s3s4s 6s7s 1z1z + 8s ロン（門前ロン 30符 + 連風牌雀頭 4符=34→40符 vs 2符=32→40符）
    // 暗刻＋連風牌雀頭で切り上げ境界を跨ぐ例: 2m3m4m 5p6p7p 2s3s4s 9m9m9m 1z + 1z単騎待ちロン（門前ロン30 + 么九暗刻8 + 単騎2 + 連風牌雀頭4=44→50符 vs 2=42→50符）
    // ツモ切り上げ境界を跨ぐ例: 2m3m4m 5p6p7p 2s3s4s 6s7s8s 1z + 1z単騎待ちツモ（基本20 + ツモ2 + 単騎2 + 連風牌4=28→30符 vs 2=26→30符）
    // 確実に符が変わる例（門前ロン30 + 待ち2 + 中張暗刻4 + 連風牌雀頭 4=40符 vs 2=38→40符... ではなく + 么九暗刻8 で 30+8+4=42→50符 vs 30+8+2=40符！）
    const doubleWindHand: HandInput = {
      closedTiles: [
        '2m', '3m', '4m', '5p', '6p', '7p', '9s', '9s', '9s', '5s', '6s', '1z', '1z',
      ],
      melds: [],
      winTile: '7s',
    };
    const dealerEastRon: RoundContext = {
      isDealer: true,
      winType: 'ron',
      roundWind: 'east',
      seatWind: 'east',
      riichi: 'riichi',
    };

    const fu4Res = calculateScore(doubleWindHand, dealerEastRon, {
      ...DEFAULT_RULE_CONFIG,
      doubleWindPairFu: 4,
    });
    const fu2Res = calculateScore(doubleWindHand, dealerEastRon, {
      ...DEFAULT_RULE_CONFIG,
      doubleWindPairFu: 2,
    });
    expect(fu4Res.ok).toBe(true);
    expect(fu2Res.ok).toBe(true);
    if (fu4Res.ok && fu2Res.ok) {
      // 基本20 + 門前ロン10 + 么九暗刻8 + 連風牌雀頭4 = 42 → 50符（親1翻 2,400点）
      expect(fu4Res.result.rawFu).toBe(42);
      expect(fu4Res.result.fu).toBe(50);
      expect(fu4Res.result.payment.ronPay).toBe(2400);
      // 基本20 + 門前ロン10 + 么九暗刻8 + 連風牌雀頭2 = 40 → 40符（親1翻 2,000点）
      expect(fu2Res.result.rawFu).toBe(40);
      expect(fu2Res.result.fu).toBe(40);
      expect(fu2Res.result.payment.ronPay).toBe(2000);
    }

    // プリセットに標準・フリー雀荘・標準三麻（1本場200点）が含まれること
    const presetIds = SETTINGS_RULE_PRESETS.map((p) => p.id);
    expect(presetIds).toContain('standard4p');
    expect(presetIds).toContain('freeJanso4p');
    const standard3p = SETTINGS_RULE_PRESETS.find((p) => p.id === 'standard3p');
    expect(standard3p?.config.honbaPoints).toBe(200);
  });

  it('storageAdapter が全 RuleConfig 項目を localStorage へ永続保存・復元できる', () => {
    const store = new Map<string, string>();
    const prevWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => {
            store.set(k, v);
          },
        },
      },
    });

    try {
      const custom: RuleConfig = {
        ...DEFAULT_RULE_CONFIG,
        kiriageMangan: true,
        doubleWindPairFu: 2,
        openPinfuRonFu: 20,
        doubleYakuman: true,
        sanmaTsumoLoss: false,
        honbaPoints: 200,
      };
      saveRuleConfig(custom);
      const loaded = loadRuleConfig();
      expect(loaded).toEqual(custom);
    } finally {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: prevWindow,
      });
    }
  });

  it('AGPL-3.0 ソース提供要件として GitHub リポジトリ URL とライセンス情報を公開している', () => {
    expect(SOURCE_REPOSITORY.licenseShortName).toBe('AGPL-3.0');
    expect(SOURCE_REPOSITORY.licenseUrl).toBe(
      'https://www.gnu.org/licenses/agpl-3.0.html',
    );
    expect(SOURCE_REPOSITORY.repositoryUrl).toBe(
      'https://github.com/yammmmy0209/m-calc',
    );
  });
});
