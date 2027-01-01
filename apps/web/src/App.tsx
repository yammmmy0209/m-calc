import {
  calculateScore,
  type PlayerCount,
  type RoundContext,
  type RuleConfig,
  type ScoreCalculationOutcome,
} from '@mahjong/mahjong-core';
import { MODEL_VERSIONS } from '@mahjong/model-assets';
import { DefaultHandLayoutAnalyzer } from '@mahjong/vision-core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createTileDetector, resolveDetectorMode } from './adapters/detectorFactory.js';
import {
  DetectorError,
  type CapturedImage,
  type DetectionFeedback,
  type MockScenarioId,
} from './adapters/detectorTypes.js';
import {
  getOnlineStatus,
  prefetchModelAssetsInBackground,
  subscribeOnlineStatus,
  type ModelCacheState,
} from './adapters/modelCacheAdapter.js';
import { loadRuleConfig, saveRuleConfig } from './adapters/storageAdapter.js';
import { scrollToPageTop } from './adapters/viewportAdapter.js';
import { SettingsModal } from './components/SettingsModal.js';
import { CaptureStep } from './features/CaptureStep.js';
import { HandReviewStep } from './features/HandReviewStep.js';
import { RoundContextStep } from './features/RoundContextStep.js';
import { ScoreResultStep } from './features/ScoreResultStep.js';
import {
  createEditableHandFromLayout,
  createEmptyEditableHand,
  createInitialDraftRoundContext,
  sanitizeStateForPlayerCount,
  toHandInput,
  toRoundContext,
  type DraftRoundContext,
  type EditableHandState,
} from './types/handEditor.js';
import { cn } from './utils/cn.js';

type WizardStep = 1 | 2 | 3 | 4;

const STEP_LABELS: readonly { readonly step: WizardStep; readonly label: string }[] = [
  { step: 1, label: '撮影' },
  { step: 2, label: '手牌' },
  { step: 3, label: '場況' },
  { step: 4, label: '点数' },
];

export function App() {
  const detectorMode = resolveDetectorMode();
  const detectorRef = useRef(createTileDetector('normal_closed'));
  const analyzer = useMemo(() => new DefaultHandLayoutAnalyzer(), []);

  const [step, setStep] = useState<WizardStep>(1);
  const [rule, setRule] = useState<RuleConfig>(() => loadRuleConfig());
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [selectedScenario, setSelectedScenario] =
    useState<MockScenarioId>('normal_closed');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [detectionFeedback, setDetectionFeedback] =
    useState<DetectionFeedback | null>(null);
  const [capturedImage, setCapturedImage] = useState<CapturedImage | null>(null);

  const [modelCacheState, setModelCacheState] = useState<ModelCacheState>(() => ({
    phase: 'idle',
    progress: 0,
    cached: false,
    backend: 'wasm',
    variant: 'fp32',
    modelVersion: MODEL_VERSIONS.modelVersion,
    message: 'オフライン環境を確認中...',
    isOnline: getOnlineStatus(),
  }));

  const [hand, setHand] = useState<EditableHandState>(() =>
    createEmptyEditableHand(),
  );
  const [draftContext, setDraftContext] = useState<DraftRoundContext>(() =>
    createInitialDraftRoundContext(),
  );
  const [calculatedContext, setCalculatedContext] =
    useState<RoundContext | null>(null);

  // ルール設定の変更が Step 4 の点数表示へ即時反映されるよう、計算結果をリアクティブに導出する
  const calculatedOutcome: ScoreCalculationOutcome | null = useMemo(() => {
    if (calculatedContext === null) {
      return null;
    }
    const handInput = toHandInput(hand, rule.playerCount);
    if (handInput === null) {
      return null;
    }
    return calculateScore(handInput, calculatedContext, rule);
  }, [hand, calculatedContext, rule]);

  const runBackgroundPrefetch = useCallback(() => {
    void prefetchModelAssetsInBackground({
      detectorMode,
      onProgress: (nextState) => setModelCacheState(nextState),
    });
  }, [detectorMode]);

  useEffect(() => {
    const detector = detectorRef.current;
    // 初回描画を妨げずバックグラウンドでモデル関連アセットをキャッシュ
    runBackgroundPrefetch();

    const unsubscribeOnline = subscribeOnlineStatus((online) => {
      setModelCacheState((prev) => ({
        ...prev,
        isOnline: online,
        phase: !online && !prev.cached ? 'offline' : prev.phase,
        message: !online
          ? prev.cached
            ? 'オフライン動作中（AI モデルキャッシュ済み）'
            : 'オフライン動作中（手動入力で点数計算できます）'
          : prev.message,
      }));
    });

    return () => {
      unsubscribeOnline();
      void detector.dispose?.();
    };
  }, [runBackgroundPrefetch]);

  // ステップ遷移時は必ずページ最上部へ戻す
  useEffect(() => {
    scrollToPageTop();
  }, [step]);

  const handleUpdateRule = (next: RuleConfig) => {
    // 四人打ち時は SPEC v1.1 §4.2 に準拠し 1 本場 = 300 点へ正規化する
    const normalized: RuleConfig =
      next.playerCount === 4 && next.honbaPoints !== 300
        ? { ...next, honbaPoints: 300 }
        : next;
    setRule(normalized);
    saveRuleConfig(normalized);

    const sanitized = sanitizeStateForPlayerCount(
      hand,
      draftContext,
      normalized.playerCount,
    );
    if (sanitized.hand !== hand) {
      setHand(sanitized.hand);
    }
    if (sanitized.draft !== draftContext) {
      setDraftContext(sanitized.draft);
    }
    if (
      normalized.playerCount === 3 &&
      calculatedContext?.seatWind === 'north'
    ) {
      setCalculatedContext(null);
      if (step === 4) {
        setStep(3);
      }
    }
  };

  const handleSwitchPlayerCount = (playerCount: PlayerCount) => {
    handleUpdateRule({
      ...rule,
      playerCount,
    });
  };

  const handleCaptureComplete = async (
    image: CapturedImage,
    scenarioOverride?: MockScenarioId,
  ) => {
    setIsAnalyzing(true);
    setDetectionFeedback(null);
    try {
      const scenario = scenarioOverride ?? selectedScenario;
      detectorRef.current.setMockScenario?.(scenario);
      const detection = await detectorRef.current.detect(image);

      // 0 枚検出時は初心者向け案内と「再撮影／手動入力」フォールバックを表示する
      if (detection.detections.length === 0) {
        setDetectionFeedback({
          code: 'NO_TILES_DETECTED',
          title: '写真から麻雀牌を見つけられませんでした',
          message:
            '牌が暗すぎる・小さすぎる・枠からはみ出している可能性があります。',
          hint: '明るい場所で手牌を横長の枠いっぱいに合わせて撮り直すか、「手動で牌を選ぶ」をお試しください。',
        });
        return;
      }

      const layout = analyzer.analyze(
        detection.detections,
        detection.imageAspectRatio,
      );
      setCapturedImage(image);
      setHand(createEditableHandFromLayout(layout));
      setDraftContext(createInitialDraftRoundContext());
      setCalculatedContext(null);
      setStep(2);
    } catch (err) {
      if (err instanceof DetectorError) {
        setDetectionFeedback({
          code: err.code,
          title: err.userTitle,
          message: err.message,
          hint: err.userHint,
        });
      } else {
        setDetectionFeedback({
          code: 'INFERENCE_FAILED',
          title: '写真の読み取りに失敗しました',
          message:
            err instanceof Error
              ? err.message
              : 'AI 認識の処理中に予期しないエラーが発生しました。',
          hint: 'もう一度撮影し直すか、「手動で牌を選ぶ」からそのまま点数計算できます。',
        });
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleStartManualInput = () => {
    setDetectionFeedback(null);
    setCapturedImage(null);
    setHand(createEmptyEditableHand());
    setDraftContext(createInitialDraftRoundContext());
    setCalculatedContext(null);
    setStep(2);
  };

  const handleCalculate = () => {
    const handInput = toHandInput(hand, rule.playerCount);
    const context = toRoundContext(draftContext);
    if (handInput === null || context === null) {
      return;
    }
    setCalculatedContext(context);
    setStep(4);
  };

  const handleNewScan = () => {
    setDetectionFeedback(null);
    setCapturedImage(null);
    setHand(createEmptyEditableHand());
    setDraftContext(createInitialDraftRoundContext());
    setCalculatedContext(null);
    setStep(1);
  };

  const handleNavigateStep = (target: WizardStep) => {
    // すでに通過した前ステップへの戻り遷移のみステッパーから許可
    if (target < step) {
      setStep(target);
    }
  };

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-stone-100 text-stone-900">
      {/* 固定トップバー：アプリタイトル ＋ 四麻/三麻切替 ＋ ルール設定 */}
      <header className="safe-top sticky top-0 z-30 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-md items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-sm font-bold text-stone-900">
              麻雀点数計算
            </h1>
            {!modelCacheState.isOnline && (
              <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                オフライン
              </span>
            )}
          </div>

          {/* 四人打ち / 三人打ち 即切替 ＋ 設定 */}
          <div className="flex items-center gap-1.5">
            <div
              role="tablist"
              aria-label="対局人数モード"
              className="flex rounded-lg bg-stone-100 p-0.5 text-xs font-semibold"
            >
              <button
                type="button"
                role="tab"
                aria-selected={rule.playerCount === 4}
                onClick={() => handleSwitchPlayerCount(4)}
                className={cn(
                  'min-h-8 rounded-md px-2.5 transition-colors duration-150',
                  rule.playerCount === 4
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-500 hover:text-stone-800',
                )}
              >
                四人打ち
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={rule.playerCount === 3}
                onClick={() => handleSwitchPlayerCount(3)}
                className={cn(
                  'min-h-8 rounded-md px-2.5 transition-colors duration-150',
                  rule.playerCount === 3
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-500 hover:text-stone-800',
                )}
              >
                三人打ち
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="ルール設定とアプリ情報"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 transition-colors duration-150 hover:border-stone-300 hover:text-stone-900"
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
          </div>
        </div>

        {/* 4 ステップ進捗ナビ（通過済みステップへ 1 タップで戻れる） */}
        <nav
          aria-label="ステップ進捗"
          className="mx-auto grid max-w-md grid-cols-4 border-t border-stone-100 px-2"
        >
          {STEP_LABELS.map((item) => {
            const current = step === item.step;
            const passed = step > item.step;
            return (
              <button
                key={item.step}
                type="button"
                disabled={!passed}
                aria-current={current ? 'step' : undefined}
                onClick={() => handleNavigateStep(item.step)}
                className={cn(
                  'relative flex min-h-9 items-center justify-center gap-1 text-xs tabular-nums transition-colors duration-150',
                  current
                    ? 'font-semibold text-emerald-800'
                    : passed
                      ? 'cursor-pointer font-medium text-stone-700 hover:text-stone-950'
                      : 'cursor-default font-normal text-stone-400',
                )}
              >
                <span>{item.step}.</span>
                <span>{item.label}</span>
                {current && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-emerald-800"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* メインステップコンテナ */}
      <main
        className={cn(
          'mx-auto max-w-md px-4 pt-4',
          step === 1 ? 'pb-8' : 'pb-28',
        )}
      >
        {step === 1 && (
          <CaptureStep
            detectorMode={detectorMode}
            selectedScenario={selectedScenario}
            isAnalyzing={isAnalyzing}
            detectionFeedback={detectionFeedback}
            modelCacheState={modelCacheState}
            onClearFeedback={() => setDetectionFeedback(null)}
            onSelectScenario={setSelectedScenario}
            onCaptureComplete={handleCaptureComplete}
            onStartManualInput={handleStartManualInput}
          />
        )}

        {step === 2 && (
          <HandReviewStep
            hand={hand}
            capturedImage={capturedImage}
            playerCount={rule.playerCount}
            onChangeHand={setHand}
            onRetake={() => setStep(1)}
            onProceed={() => setStep(3)}
          />
        )}

        {step === 3 && (
          <RoundContextStep
            hand={hand}
            draft={draftContext}
            rule={rule}
            onChangeHand={setHand}
            onChangeDraft={setDraftContext}
            onBack={() => setStep(2)}
            onCalculate={handleCalculate}
          />
        )}

        {step === 4 &&
          calculatedOutcome !== null &&
          calculatedContext !== null && (
            <ScoreResultStep
              outcome={calculatedOutcome}
              hand={hand}
              context={calculatedContext}
              rule={rule}
              onEditHand={() => setStep(2)}
              onEditContext={() => setStep(3)}
              onNewScan={handleNewScan}
            />
          )}
      </main>

      <SettingsModal
        open={settingsOpen}
        rule={rule}
        modelCacheState={modelCacheState}
        onChange={handleUpdateRule}
        onRecheckCache={runBackgroundPrefetch}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
