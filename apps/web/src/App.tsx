import {
  calculateScore,
  type PlayerCount,
  type RoundContext,
  type RuleConfig,
  type ScoreCalculationOutcome,
} from '@mahjong/mahjong-core';
import { DefaultHandLayoutAnalyzer } from '@mahjong/vision-core';
import { useMemo, useRef, useState } from 'react';
import { createTileDetector, resolveDetectorMode } from './adapters/detectorFactory.js';
import type { CapturedImage, MockScenarioId } from './adapters/detectorTypes.js';
import { loadRuleConfig, saveRuleConfig } from './adapters/storageAdapter.js';
import { SettingsModal } from './components/SettingsModal.js';
import { CaptureStep } from './features/CaptureStep.js';
import { HandReviewStep } from './features/HandReviewStep.js';
import { RoundContextStep } from './features/RoundContextStep.js';
import { ScoreResultStep } from './features/ScoreResultStep.js';
import {
  createEditableHandFromLayout,
  createEmptyEditableHand,
  createInitialDraftRoundContext,
  toHandInput,
  toRoundContext,
  type DraftRoundContext,
  type EditableHandState,
} from './types/handEditor.js';

type WizardStep = 1 | 2 | 3 | 4;

const STEP_LABELS: readonly { readonly step: WizardStep; readonly label: string }[] = [
  { step: 1, label: '1. 撮影' },
  { step: 2, label: '2. 確認' },
  { step: 3, label: '3. 場況' },
  { step: 4, label: '4. 点数' },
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
  const [capturedImage, setCapturedImage] = useState<CapturedImage | null>(null);

  const [hand, setHand] = useState<EditableHandState>(() =>
    createEmptyEditableHand(),
  );
  const [draftContext, setDraftContext] = useState<DraftRoundContext>(() =>
    createInitialDraftRoundContext(),
  );
  const [calculatedOutcome, setCalculatedOutcome] =
    useState<ScoreCalculationOutcome | null>(null);
  const [calculatedContext, setCalculatedContext] =
    useState<RoundContext | null>(null);

  const handleUpdateRule = (next: RuleConfig) => {
    setRule(next);
    saveRuleConfig(next);
  };

  const handleSwitchPlayerCount = (playerCount: PlayerCount) => {
    const next: RuleConfig = {
      ...rule,
      playerCount,
    };
    handleUpdateRule(next);
    // 三麻切替時に自風が北だった場合は未選択へ戻す
    if (playerCount === 3 && draftContext.seatWind === 'north') {
      setDraftContext((prev) => ({ ...prev, seatWind: null }));
    }
  };

  const handleCaptureComplete = async (
    image: CapturedImage,
    scenarioOverride?: MockScenarioId,
  ) => {
    setIsAnalyzing(true);
    try {
      const scenario = scenarioOverride ?? selectedScenario;
      detectorRef.current.setMockScenario?.(scenario);
      const detection = await detectorRef.current.detect(image);
      const layout = analyzer.analyze(
        detection.detections,
        detection.imageAspectRatio,
      );
      setCapturedImage(image);
      setHand(createEditableHandFromLayout(layout));
      setDraftContext(createInitialDraftRoundContext());
      setCalculatedOutcome(null);
      setCalculatedContext(null);
      setStep(2);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleStartManualInput = () => {
    setCapturedImage(null);
    setHand(createEmptyEditableHand());
    setDraftContext(createInitialDraftRoundContext());
    setCalculatedOutcome(null);
    setCalculatedContext(null);
    setStep(2);
  };

  const handleCalculate = () => {
    const handInput = toHandInput(hand);
    const context = toRoundContext(draftContext);
    if (handInput === null || context === null) {
      return;
    }
    const outcome = calculateScore(handInput, context, rule);
    setCalculatedContext(context);
    setCalculatedOutcome(outcome);
    setStep(4);
  };

  const handleNewScan = () => {
    setCapturedImage(null);
    setHand(createEmptyEditableHand());
    setDraftContext(createInitialDraftRoundContext());
    setCalculatedOutcome(null);
    setCalculatedContext(null);
    setStep(1);
  };

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-[#f5f6f2] pb-8 text-slate-900">
      {/* 固定トップバー：四麻/三麻切替 ＋ ルール設定 */}
      <header className="sticky top-0 z-30 border-b border-emerald-900/10 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-md items-center justify-between gap-2 px-4 py-2.5">
          <div className="min-w-0">
            <h1 className="truncate text-sm font-black tracking-tight text-emerald-950">
              麻雀カメラ点数計算
            </h1>
            <p className="text-[10px] font-semibold text-slate-500">
              初心者向けステップガイド
            </p>
          </div>

          {/* 四人打ち / 三人打ち 即切替タブ */}
          <div className="flex items-center gap-1.5">
            <div
              role="tablist"
              aria-label="対局人数モード"
              className="flex rounded-xl bg-slate-100 p-0.5 text-xs font-bold"
            >
              <button
                type="button"
                role="tab"
                aria-selected={rule.playerCount === 4}
                onClick={() => handleSwitchPlayerCount(4)}
                className={`min-h-8 rounded-lg px-2.5 transition ${
                  rule.playerCount === 4
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                四人打ち
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={rule.playerCount === 3}
                onClick={() => handleSwitchPlayerCount(3)}
                className={`min-h-8 rounded-lg px-2.5 transition ${
                  rule.playerCount === 3
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                三人打ち
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="ルール設定とアプリ情報"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:border-emerald-500"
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
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
          </div>
        </div>

        {/* 4 ステップ進捗バー */}
        <nav
          aria-label="ステップ進捗"
          className="mx-auto grid max-w-md grid-cols-4 gap-1 px-4 pb-2"
        >
          {STEP_LABELS.map((item) => {
            const current = step === item.step;
            const passed = step > item.step;
            return (
              <div
                key={item.step}
                className={`rounded-lg py-1 text-center text-[11px] font-bold transition ${
                  current
                    ? 'bg-emerald-700 text-white'
                    : passed
                      ? 'bg-emerald-100 text-emerald-900'
                      : 'bg-slate-100 text-slate-400'
                }`}
              >
                {item.label}
              </div>
            );
          })}
        </nav>
      </header>

      {/* メインステップコンテナ */}
      <main className="mx-auto max-w-md px-4 pt-4">
        {step === 1 && (
          <CaptureStep
            detectorMode={detectorMode}
            selectedScenario={selectedScenario}
            isAnalyzing={isAnalyzing}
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
        onChange={handleUpdateRule}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
