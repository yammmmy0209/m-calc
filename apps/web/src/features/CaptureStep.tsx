import { useEffect, useRef, useState } from 'react';
import type {
  CapturedImage,
  DetectionFeedback,
  DetectorMode,
  MockScenarioId,
} from '../adapters/detectorTypes.js';
import type { ModelCacheState } from '../adapters/modelCacheAdapter.js';
import {
  captureFromVideoElement,
  loadResizedAlbumImage,
  startCameraStream,
  type CameraSession,
} from '../adapters/imageAdapter.js';
import {
  createMockCapturedImage,
  MOCK_SCENARIOS,
} from '../adapters/mockTileDetector.js';

export interface CaptureStepProps {
  readonly detectorMode: DetectorMode;
  readonly selectedScenario: MockScenarioId;
  readonly isAnalyzing: boolean;
  readonly detectionFeedback: DetectionFeedback | null;
  readonly modelCacheState: ModelCacheState;
  readonly onClearFeedback: () => void;
  readonly onSelectScenario: (scenario: MockScenarioId) => void;
  readonly onCaptureComplete: (image: CapturedImage, scenarioOverride?: MockScenarioId) => void;
  readonly onStartManualInput: () => void;
}

/**
 * Step 1: 横長ガイド枠付きカメラ／アルバム選択／手動入力／モック 4 シナリオ切替画面
 */
export function CaptureStep({
  detectorMode,
  selectedScenario,
  isAnalyzing,
  detectionFeedback,
  modelCacheState,
  onClearFeedback,
  onSelectScenario,
  onCaptureComplete,
  onStartManualInput,
}: CaptureStepProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sessionRef = useRef<CameraSession | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isReadingAlbum, setIsReadingAlbum] = useState(false);

  const stopCamera = () => {
    if (sessionRef.current !== null) {
      sessionRef.current.stop();
      sessionRef.current = null;
    }
    if (videoRef.current !== null) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const handleStartCamera = async () => {
    setCameraError(null);
    try {
      const session = await startCameraStream();
      sessionRef.current = session;
      setCameraActive(true);
      // video 要素へストリームをアタッチ
      requestAnimationFrame(() => {
        if (videoRef.current !== null) {
          videoRef.current.srcObject = session.stream;
          void videoRef.current.play();
        }
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'カメラを起動できませんでした。アルバムや手動入力をお使いください。';
      setCameraError(msg);
    }
  };

  const handleTakePhoto = () => {
    if (videoRef.current === null) {
      return;
    }
    try {
      const image = captureFromVideoElement(videoRef.current);
      stopCamera();
      onCaptureComplete(image);
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : '撮影に失敗しました。もう一度お試しください。',
      );
    }
  };

  const handleAlbumChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file === undefined) {
      return;
    }
    setCameraError(null);
    setIsReadingAlbum(true);
    try {
      const image = await loadResizedAlbumImage(file);
      stopCamera();
      onCaptureComplete(image);
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : '画像の読み込みに失敗しました。',
      );
    } finally {
      setIsReadingAlbum(false);
    }
  };

  const handleRunMockScenario = (scenario: MockScenarioId) => {
    onSelectScenario(scenario);
    stopCamera();
    const mockImage = createMockCapturedImage(scenario);
    onCaptureComplete(mockImage, scenario);
  };

  return (
    <div className="space-y-4">
      {/* モデル未配置・推論失敗・0 枚検出時の初心者向けフォールバック案内 */}
      {detectionFeedback !== null && (
        <section
          role="alert"
          className="rounded-3xl border border-amber-300 bg-amber-50 p-4 shadow-sm"
        >
          <p className="text-sm font-extrabold text-amber-950">
            {detectionFeedback.title}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-amber-900">
            {detectionFeedback.message}
          </p>
          <p className="mt-1.5 rounded-xl bg-white/80 px-3 py-2 text-xs leading-relaxed text-slate-700">
            {detectionFeedback.hint}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onClearFeedback();
                void handleStartCamera();
              }}
              className="min-h-11 rounded-xl border border-amber-400 bg-white px-3 text-xs font-bold text-amber-950"
            >
              もう一度撮影する
            </button>
            <button
              type="button"
              onClick={onStartManualInput}
              className="min-h-11 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white shadow-sm"
            >
              手動で牌を選ぶ
            </button>
          </div>
        </section>
      )}

      {/* 横長ガイド枠付きカメラエリア */}
      <section className="overflow-hidden rounded-3xl border border-emerald-900/15 bg-slate-900 text-white shadow-lg">
        <div className="relative aspect-16/10 w-full bg-gradient-to-br from-emerald-950 via-emerald-900 to-slate-900">
          {cameraActive ? (
            <video
              ref={videoRef}
              playsInline
              muted
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center px-5 text-center">
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-emerald-200">
                <span>STEP 1</span>
                <span>•</span>
                <span>手牌を読み取る</span>
              </div>
              <p className="text-sm font-bold text-white">
                手牌を横長の枠に合わせて撮影してください
              </p>
              <p className="mt-1 text-xs text-emerald-100/80">
                真上〜少し斜めから、あがり牌を右端に少し離して撮ると正確です
              </p>
            </div>
          )}

          {/* 横長ガイド枠オーバーレイ */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
            <div className="h-[58%] w-full rounded-2xl border-2 border-dashed border-emerald-300/80 bg-emerald-400/5 shadow-[inset_0_0_24px_rgba(16,185,129,0.12)]">
              <div className="flex h-full items-end justify-between px-3 pb-1.5 text-[10px] font-semibold text-emerald-200/90">
                <span>← 手牌（門前）</span>
                <span>あがり牌・鳴き →</span>
              </div>
            </div>
          </div>
        </div>

        {/* カメラ操作ボタン群 */}
        <div className="space-y-2.5 bg-slate-900/95 p-4">
          {cameraError !== null && (
            <p
              role="alert"
              className="rounded-xl bg-red-500/20 px-3 py-2 text-xs font-medium text-red-200"
            >
              {cameraError}
            </p>
          )}

          {cameraActive ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleTakePhoto}
                disabled={isAnalyzing}
                className="flex-1 min-h-12 rounded-2xl bg-emerald-500 px-4 text-base font-bold text-slate-950 shadow active:scale-[0.98] disabled:opacity-50"
              >
                {isAnalyzing ? '認識中...' : '撮影して認識する'}
              </button>
              <button
                type="button"
                onClick={stopCamera}
                className="min-h-12 rounded-2xl bg-slate-700 px-4 text-sm font-bold text-white"
              >
                やめる
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleStartCamera}
              disabled={isAnalyzing}
              className="w-full min-h-12 rounded-2xl bg-emerald-500 px-4 text-base font-bold text-slate-950 shadow transition hover:bg-emerald-400 active:scale-[0.98] disabled:opacity-50"
            >
              カメラを起動して撮影
            </button>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isAnalyzing || isReadingAlbum}
              className="min-h-12 rounded-2xl border border-white/20 bg-white/10 px-3 text-sm font-bold text-white transition hover:bg-white/15 active:scale-[0.98] disabled:opacity-50"
            >
              {isReadingAlbum ? '読み込み中...' : 'アルバムから選ぶ'}
            </button>
            <button
              type="button"
              onClick={onStartManualInput}
              disabled={isAnalyzing}
              className="min-h-12 rounded-2xl border border-amber-300/40 bg-amber-400/15 px-3 text-sm font-bold text-amber-100 transition hover:bg-amber-400/25 active:scale-[0.98] disabled:opacity-50"
            >
              手動で牌を選ぶ
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleAlbumChange}
            className="hidden"
          />

          {/* 控えめなバックグラウンドモデルキャッシュ進捗・オフライン状態バー */}
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl bg-white/5 px-3 py-2 text-[11px] text-slate-300"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-medium">
                {modelCacheState.message}
              </span>
              <span className="shrink-0 font-bold text-emerald-300">
                {modelCacheState.phase === 'downloading'
                  ? `${modelCacheState.progress}%`
                  : modelCacheState.phase === 'ready'
                    ? '準備完了'
                    : modelCacheState.isOnline
                      ? modelCacheState.modelVersion.startsWith('v')
                        ? modelCacheState.modelVersion
                        : `v${modelCacheState.modelVersion}`
                      : 'OFFLINE'}
              </span>
            </div>
            {(modelCacheState.phase === 'checking' ||
              modelCacheState.phase === 'downloading') && (
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                  style={{ width: `${modelCacheState.progress}%` }}
                />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* モックモード時の 4 シナリオ切替パネル */}
      {detectorMode === 'mock' && (
        <section
          aria-label="モック検出シナリオ選択"
          className="rounded-3xl border border-emerald-200 bg-white p-4 shadow-sm"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-emerald-950">
                お試しモック認識（4 シナリオ）
              </h2>
              <p className="text-xs text-slate-500">
                カメラなしでサンプル手牌から点数計算まで体験できます
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
              MOCK
            </span>
          </div>

          <div className="space-y-2">
            {MOCK_SCENARIOS.map((scenario) => {
              const active = selectedScenario === scenario.id;
              return (
                <div
                  key={scenario.id}
                  className={`rounded-2xl border p-3 transition ${
                    active
                      ? 'border-emerald-600 bg-emerald-50/70'
                      : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectScenario(scenario.id)}
                      className="flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-900">
                          {scenario.title}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                        {scenario.description}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRunMockScenario(scenario.id)}
                      disabled={isAnalyzing}
                      className="shrink-0 min-h-10 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-800 active:scale-95 disabled:opacity-50"
                    >
                      認識する
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
