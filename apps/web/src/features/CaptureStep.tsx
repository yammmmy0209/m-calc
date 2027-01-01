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
import { cn } from '../utils/cn.js';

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

  const progressRatio = Math.max(0, Math.min(1, modelCacheState.progress / 100));

  return (
    <div className="space-y-4">
      {/* モデル未配置・推論失敗・0 枚検出時の初心者向けフォールバック案内 */}
      {detectionFeedback !== null && (
        <section
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 p-4"
        >
          <p className="text-sm font-semibold text-amber-950 text-balance">
            {detectionFeedback.title}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-amber-900 text-pretty">
            {detectionFeedback.message}
          </p>
          <p className="mt-2 border-t border-amber-200/80 pt-2 text-xs leading-relaxed text-stone-700 text-pretty">
            {detectionFeedback.hint}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onClearFeedback();
                void handleStartCamera();
              }}
              className="min-h-10 rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-900 transition-colors duration-150 hover:bg-stone-50"
            >
              もう一度撮影
            </button>
            <button
              type="button"
              onClick={onStartManualInput}
              className="min-h-10 rounded-lg bg-emerald-800 px-3 text-xs font-semibold text-white transition-colors duration-150 hover:bg-emerald-900"
            >
              手動で牌を選ぶ
            </button>
          </div>
        </section>
      )}

      {/* 横長ガイド枠付きカメラエリア */}
      <section className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-xs">
        <div className="relative aspect-16/10 w-full bg-stone-900">
          {cameraActive ? (
            <video
              ref={videoRef}
              playsInline
              muted
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center">
              <p className="text-sm font-semibold text-white text-balance">
                手牌を横長の枠に合わせて撮影してください
              </p>
              <p className="mt-1 text-xs text-stone-300 text-pretty">
                真上〜少し斜めから、あがり牌を右端に少し離すと正確に読み取れます
              </p>
            </div>
          )}

          {/* カメラファインダー風ガイド枠 */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
            <div className="relative h-[58%] w-full rounded-lg border border-dashed border-white/50">
              {/* 四隅のコーナーマーク */}
              <span className="absolute -top-px -left-px size-3 rounded-tl-sm border-t-2 border-l-2 border-white" />
              <span className="absolute -top-px -right-px size-3 rounded-tr-sm border-t-2 border-r-2 border-white" />
              <span className="absolute -bottom-px -left-px size-3 rounded-bl-sm border-b-2 border-l-2 border-white" />
              <span className="absolute -bottom-px -right-px size-3 rounded-br-sm border-b-2 border-r-2 border-white" />
              <div className="flex h-full items-end justify-between px-2.5 pb-1.5 text-[10px] font-medium text-white/80">
                <span>手牌（門前）</span>
                <span>あがり牌・鳴き</span>
              </div>
            </div>
          </div>
        </div>

        {/* 操作ボタン群 */}
        <div className="space-y-2.5 p-3.5">
          {cameraError !== null && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 text-pretty"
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
                className="min-h-12 flex-1 rounded-lg bg-emerald-800 px-4 text-sm font-semibold text-white transition-colors duration-150 hover:bg-emerald-900 disabled:opacity-50"
              >
                {isAnalyzing ? '認識しています...' : '撮影して認識する'}
              </button>
              <button
                type="button"
                onClick={stopCamera}
                className="min-h-12 rounded-lg border border-stone-300 bg-white px-4 text-sm font-medium text-stone-700 transition-colors duration-150 hover:bg-stone-50"
              >
                やめる
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleStartCamera}
              disabled={isAnalyzing}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-emerald-800 px-4 text-sm font-semibold text-white transition-colors duration-150 hover:bg-emerald-900 disabled:opacity-50"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                <circle cx="12" cy="13" r="3" />
              </svg>
              カメラで手牌を撮影
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isAnalyzing || isReadingAlbum}
              className="min-h-11 rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800 transition-colors duration-150 hover:bg-stone-50 disabled:opacity-50"
            >
              {isReadingAlbum ? '読み込み中...' : 'アルバムから選ぶ'}
            </button>
            <button
              type="button"
              onClick={onStartManualInput}
              disabled={isAnalyzing}
              className="min-h-11 rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800 transition-colors duration-150 hover:bg-stone-50 disabled:opacity-50"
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

          {/* 控えめなモデルキャッシュ・オフライン状態行 */}
          <div
            role="status"
            aria-live="polite"
            className="border-t border-stone-100 pt-2.5 text-[11px] text-stone-500"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">{modelCacheState.message}</span>
              <span className="shrink-0 font-semibold text-stone-700 tabular-nums">
                {modelCacheState.phase === 'downloading'
                  ? `${modelCacheState.progress}%`
                  : modelCacheState.phase === 'ready'
                    ? '準備完了'
                    : modelCacheState.isOnline
                      ? modelCacheState.modelVersion.startsWith('v')
                        ? modelCacheState.modelVersion
                        : `v${modelCacheState.modelVersion}`
                      : 'オフライン'}
              </span>
            </div>
            {(modelCacheState.phase === 'checking' ||
              modelCacheState.phase === 'downloading') && (
              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-stone-200">
                <div
                  className="h-full w-full origin-left rounded-full bg-emerald-800 transition-transform duration-150"
                  style={{ transform: `scaleX(${progressRatio})` }}
                />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* モックモード時の 4 シナリオ切替パネル（1 タップで即検証） */}
      {detectorMode === 'mock' && (
        <section
          aria-label="モック検出シナリオ選択"
          className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-xs"
        >
          <div className="border-b border-stone-200 px-4 py-3">
            <h2 className="text-sm font-semibold text-stone-900 text-balance">
              サンプル手牌で試す
            </h2>
            <p className="mt-0.5 text-xs text-stone-500 text-pretty">
              カメラを使わずに認識〜点数計算まで確認できます
            </p>
          </div>

          <div className="divide-y divide-stone-200">
            {MOCK_SCENARIOS.map((scenario) => {
              const active = selectedScenario === scenario.id;
              return (
                <button
                  key={scenario.id}
                  type="button"
                  disabled={isAnalyzing}
                  onClick={() => handleRunMockScenario(scenario.id)}
                  className={cn(
                    'flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-150 disabled:opacity-50',
                    active ? 'bg-emerald-50/50' : 'hover:bg-stone-50',
                  )}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-stone-900">
                      {scenario.title}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-stone-500 text-pretty">
                      {scenario.description}
                    </p>
                  </div>
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className="shrink-0 text-stone-400"
                  >
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
