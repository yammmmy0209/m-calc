import {
  DEFAULT_RULE_CONFIG,
  RULE_PRESETS,
  type RuleConfig,
} from '@mahjong/mahjong-core';
import { MODEL_VERSIONS } from '@mahjong/model-assets';
import { useEffect, useId, useRef, useState } from 'react';
import { attachModalAccessibility } from '../adapters/dialogAdapter.js';
import {
  clearAllModelCaches,
  type ModelCacheState,
} from '../adapters/modelCacheAdapter.js';
import { cn } from '../utils/cn.js';
import { HelpTip } from './HelpTip.js';

/** AGPL-3.0 のソースコード提供要件に基づく GitHub リポジトリ情報 */
export const SOURCE_REPOSITORY = {
  licenseName: 'GNU Affero General Public License v3.0 (AGPL-3.0)',
  licenseShortName: 'AGPL-3.0',
  licenseUrl: 'https://www.gnu.org/licenses/agpl-3.0.html',
  repositoryUrl: 'https://github.com/yammmmy0209/m-calc',
} as const;

export interface SettingsModalProps {
  readonly open: boolean;
  readonly rule: RuleConfig;
  readonly modelCacheState?: ModelCacheState;
  readonly onChange: (next: RuleConfig) => void;
  readonly onRecheckCache?: () => void;
  readonly onClose: () => void;
}

interface PresetOption {
  readonly id: 'standard4p' | 'freeJanso4p' | 'mLeague4p' | 'standard3p';
  readonly label: string;
  readonly summary: string;
  readonly config: RuleConfig;
}

/** 初心者でもワンタップで切り替えられるルールプリセット（標準 / フリー雀荘 / Mリーグ風 / 三麻） */
export const SETTINGS_RULE_PRESETS: readonly PresetOption[] = [
  {
    id: 'standard4p',
    label: '標準（四麻）',
    summary: '雀魂・一般ネット麻雀の基本ルール',
    config: { ...RULE_PRESETS.standard4p },
  },
  {
    id: 'freeJanso4p',
    label: 'フリー雀荘',
    summary: '切り上げ満貫・赤あり・ダブル役満あり',
    config: {
      ...DEFAULT_RULE_CONFIG,
      playerCount: 4,
      kiriageMangan: true,
      redDora: true,
      kuitan: true,
      doubleWindPairFu: 4,
      openPinfuRonFu: 30,
      kazoeYakuman: true,
      doubleYakuman: true,
      multipleYakuman: true,
    },
  },
  {
    id: 'mLeague4p',
    label: 'Mリーグ風',
    summary: '切り上げ満貫 ON・赤あり・ダブル役満なし',
    config: { ...RULE_PRESETS.mLeague4p },
  },
  {
    id: 'standard3p',
    label: '標準（三麻）',
    summary: '三人打ち・ツモ損あり・北抜きドラ対応',
    config: { ...RULE_PRESETS.standard3p },
  },
];

function isSameRuleConfig(a: RuleConfig, b: RuleConfig): boolean {
  return (
    a.playerCount === b.playerCount &&
    a.kiriageMangan === b.kiriageMangan &&
    a.redDora === b.redDora &&
    a.kuitan === b.kuitan &&
    a.doubleWindPairFu === b.doubleWindPairFu &&
    a.openPinfuRonFu === b.openPinfuRonFu &&
    a.kazoeYakuman === b.kazoeYakuman &&
    a.doubleYakuman === b.doubleYakuman &&
    a.multipleYakuman === b.multipleYakuman &&
    a.sanmaTsumoLoss === b.sanmaTsumoLoss &&
    a.honbaPoints === b.honbaPoints
  );
}

/**
 * 歯車アイコンから開く詳細ローカルルール設定・このアプリについて / ライセンス表示モーダル
 */
export function SettingsModal({
  open,
  rule,
  modelCacheState,
  onChange,
  onRecheckCache,
  onClose,
}: SettingsModalProps) {
  const [cacheMessage, setCacheMessage] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open || dialogRef.current === null) {
      return;
    }
    return attachModalAccessibility(dialogRef.current, onClose);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const update = <K extends keyof RuleConfig>(key: K, value: RuleConfig[K]) => {
    onChange({ ...rule, [key]: value });
  };

  const handleClearCache = async () => {
    await clearAllModelCaches();
    setCacheMessage('保存済みモデルキャッシュをクリアしました。');
    onRecheckCache?.();
  };

  const { attribution } = MODEL_VERSIONS;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 sm:items-center sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-stone-100 shadow-xl outline-none sm:rounded-2xl"
      >
        {/* 固定ヘッダー */}
        <div className="shrink-0 border-b border-stone-200 bg-white px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2
                id={titleId}
                className="text-base font-semibold text-stone-900 text-balance"
              >
                ルール設定・アプリ情報
              </h2>
              <p className="text-xs text-stone-500">
                変更は自動保存され、計算結果にもすぐ反映されます
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="設定を閉じる"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-stone-500 transition-colors duration-150 hover:bg-stone-100 hover:text-stone-900"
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
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* スクロール本文 */}
        <div className="safe-bottom flex-1 space-y-5 overflow-y-auto px-4 py-4">
          {/* ワンタッププリセット */}
          <section aria-label="ルールプリセット">
            <h3 className="mb-2 text-xs font-semibold text-stone-500">
              ルールプリセット
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {SETTINGS_RULE_PRESETS.map((preset) => {
                const active = isSameRuleConfig(rule, preset.config);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChange({ ...preset.config })}
                    className={cn(
                      'rounded-xl border p-3 text-left transition-colors duration-150',
                      active
                        ? 'border-emerald-800 bg-emerald-50/70'
                        : 'border-stone-200 bg-white hover:border-stone-300',
                    )}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={cn(
                          'text-xs font-semibold',
                          active ? 'text-emerald-950' : 'text-stone-900',
                        )}
                      >
                        {preset.label}
                      </span>
                      {active && (
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                          className="shrink-0 text-emerald-800"
                        >
                          <path d="M20 6 9 17l-5-5" />
                        </svg>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-stone-500 text-pretty">
                      {preset.summary}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 詳細ローカルルール設定（全 11 項目を 1 つの整然としたリスト面へ） */}
          <section aria-label="詳細ローカルルール">
            <h3 className="mb-2 text-xs font-semibold text-stone-500">
              詳細ローカルルール
            </h3>

            <div className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
              <SegmentedRow
                label="ゲーム形式"
                hint="四人打ち（34種）または三人打ち（萬子2〜8なし・北抜き対応）"
                options={[
                  { value: 4 as const, label: '四人打ち' },
                  { value: 3 as const, label: '三人打ち' },
                ]}
                value={rule.playerCount}
                onChange={(v) => update('playerCount', v)}
              />

              <ToggleRow
                label="切り上げ満貫"
                hint="30符4翻（子7,700→8,000点）・60符3翻を満貫に繰り上げる"
                helpTitle="切り上げ満貫とは？"
                helpDescription="通常は 30符4翻＝子ロン 7,700点・親ロン 11,600点ですが、切り上げ満貫 ON では満貫（8,000点 / 12,000点）として計算します。Mリーグや多くのフリー雀荘で採用されています。"
                checked={rule.kiriageMangan}
                onChange={(v) => update('kiriageMangan', v)}
              />

              <ToggleRow
                label="赤ドラ"
                hint="赤い 5（赤五萬・赤五筒・赤五索）を各 ＋1 翻として数える"
                checked={rule.redDora}
                onChange={(v) => update('redDora', v)}
              />

              <ToggleRow
                label="食いタン（鳴きタンヤオ）"
                hint="ポン・チーをしていても 2〜8 だけのタンヤオを認める"
                checked={rule.kuitan}
                onChange={(v) => update('kuitan', v)}
              />

              <SegmentedRow
                label="連風牌の雀頭"
                hint="東場東家の「東」など、場風と自風が重なるアタマの符"
                helpTitle="連風牌（レンプウハイ）の雀頭"
                helpDescription="東場の親が「東」を 2 枚（アタマ）にしたとき、場風2符＋自風2符の合計 4 符にするルールと、2 符に抑えるルールがあります。"
                options={[
                  { value: 4 as const, label: '4符' },
                  { value: 2 as const, label: '2符' },
                ]}
                value={rule.doubleWindPairFu}
                onChange={(v) => update('doubleWindPairFu', v)}
              />

              <SegmentedRow
                label="食い平和形ロン"
                hint="鳴きあり・待ちや刻子で符がつかないロンあがりの符扱い"
                helpTitle="食い平和形ロン（0符ベース）"
                helpDescription="ポン・チーをした状態で符が 0 しか付かないロンあがりは、標準ルールでは 30 符に切り上げます。特殊ルールでは 20 符扱いにします。"
                options={[
                  { value: 30 as const, label: '30符' },
                  { value: 20 as const, label: '20符' },
                ]}
                value={rule.openPinfuRonFu}
                onChange={(v) => update('openPinfuRonFu', v)}
              />

              <ToggleRow
                label="数え役満（13翻以上）"
                hint="ON: 13翻以上を役満にする / OFF: 三倍満止まり"
                checked={rule.kazoeYakuman}
                onChange={(v) => update('kazoeYakuman', v)}
              />

              <ToggleRow
                label="ダブル役満"
                hint="純正九蓮・四暗刻単騎・国士13面・大四喜を 2 倍役満にする"
                checked={rule.doubleYakuman}
                onChange={(v) => update('doubleYakuman', v)}
              />

              <ToggleRow
                label="役満の複合"
                hint="複数の役満が同時に成立したとき合算する（OFF はシングル上限）"
                checked={rule.multipleYakuman}
                onChange={(v) => update('multipleYakuman', v)}
              />

              <ToggleRow
                label="三麻ツモ損あり"
                hint={
                  rule.playerCount === 4
                    ? '三人打ち時に適用：四麻と同じ各家額を 2 人から徴収'
                    : 'ON: 四麻と同じ各家額を 2 人から徴収 / OFF: 折半して上乗せ'
                }
                helpTitle="三麻のツモ損とは？"
                helpDescription="三人打ちでツモあがりしたとき、いない北家の分の点数を減るままにするのが「ツモ損あり」、残りの 2 人で分け合って払うのが「ツモ損なし」です。"
                checked={rule.sanmaTsumoLoss}
                onChange={(v) => update('sanmaTsumoLoss', v)}
              />

              <SegmentedRow
                label="1 本場の点数"
                hint={
                  rule.playerCount === 4
                    ? '四人打ちは 300 点固定（三人打ち時は 200 点へ切替可）'
                    : '連荘や流局で増える 1 本場あたりの加算点（標準三麻 200 点）'
                }
                options={[
                  { value: 300 as const, label: '300点' },
                  { value: 200 as const, label: '200点' },
                ]}
                disabledValues={rule.playerCount === 4 ? [200] : undefined}
                value={rule.honbaPoints}
                onChange={(v) => update('honbaPoints', v)}
              />
            </div>
          </section>

          {/* このアプリについて / ライセンス（AGPL-3.0 ソース提供・CC BY 4.0 帰属表記・PWA キャッシュ情報） */}
          <section
            className="space-y-2.5 text-xs leading-relaxed text-stone-600"
            aria-label="このアプリについてとライセンス"
          >
            <h3 className="text-xs font-semibold text-stone-500">
              このアプリについて / ライセンス
            </h3>

            <div className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white">
              <div className="p-3.5">
                <p className="font-semibold text-stone-900">
                  プライバシー・オフライン対応
                </p>
                <p className="mt-1 text-pretty">
                  撮影した手牌画像や点数計算はすべてお使いの端末内（ブラウザ内）だけで完結し、外部サーバーへ送信されません。PWA としてホーム画面に追加するとオフラインでも利用できます。
                </p>
                {modelCacheState !== undefined && (
                  <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-stone-800 tabular-nums">
                        モデル定義{' '}
                        {modelCacheState.modelVersion.startsWith('v')
                          ? modelCacheState.modelVersion
                          : `v${modelCacheState.modelVersion}`}
                      </p>
                      <p className="truncate text-[11px] text-stone-500">
                        {modelCacheState.message}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleClearCache()}
                      className="shrink-0 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-stone-700 transition-colors duration-150 hover:bg-stone-100"
                    >
                      再確認
                    </button>
                  </div>
                )}
                {cacheMessage !== null && (
                  <p className="mt-2 text-[11px] font-medium text-emerald-800">
                    {cacheMessage}
                  </p>
                )}
              </div>

              <div className="p-3.5">
                <p className="font-semibold text-stone-900">
                  ソースコード・ライセンス（{SOURCE_REPOSITORY.licenseShortName}）
                </p>
                <p className="mt-1 text-pretty">
                  本アプリのソースコードおよび認識モデル（Ultralytics YOLO11 ベース）は{' '}
                  {SOURCE_REPOSITORY.licenseShortName} のもとで公開しています。ソースコードは以下の GitHub リポジトリから取得できます。
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-4">
                  <li>
                    ライセンス:{' '}
                    <a
                      href={SOURCE_REPOSITORY.licenseUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-emerald-800 underline underline-offset-2 hover:text-emerald-950"
                    >
                      {SOURCE_REPOSITORY.licenseName}
                    </a>
                  </li>
                  <li className="break-all">
                    ソースコード（GitHub）:{' '}
                    <a
                      href={SOURCE_REPOSITORY.repositoryUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-800 underline underline-offset-2 hover:text-emerald-950"
                    >
                      {SOURCE_REPOSITORY.repositoryUrl}
                    </a>
                  </li>
                </ul>
              </div>

              <div className="p-3.5">
                <p className="font-semibold text-stone-900">
                  データセット・ライセンス帰属表記（{attribution.license}）
                </p>
                <p className="mt-1 text-pretty">
                  本アプリの麻雀牌認識モデルは、以下の公開データセットを利用して学習しています。
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-4">
                  <li>
                    データセット:{' '}
                    <span className="font-medium text-stone-900">
                      {attribution.datasetName}
                    </span>{' '}
                    ({attribution.datasetVersion})
                  </li>
                  <li>作者: {attribution.author}</li>
                  <li>
                    ライセンス:{' '}
                    <a
                      href={attribution.licenseUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-emerald-800 underline underline-offset-2 hover:text-emerald-950"
                    >
                      {attribution.license}
                    </a>
                  </li>
                  <li className="break-all">
                    URL:{' '}
                    <a
                      href={attribution.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-800 underline underline-offset-2 hover:text-emerald-950"
                    >
                      {attribution.url}
                    </a>
                  </li>
                </ul>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

interface ToggleRowProps {
  readonly label: string;
  readonly hint: string;
  readonly helpTitle?: string;
  readonly helpDescription?: string;
  readonly checked: boolean;
  readonly onChange: (value: boolean) => void;
}

function ToggleRow({
  label,
  hint,
  helpTitle,
  helpDescription,
  checked,
  onChange,
}: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center text-sm font-medium text-stone-900">
          <span>{label}</span>
          {helpTitle !== undefined && helpDescription !== undefined && (
            <HelpTip title={helpTitle} description={helpDescription} />
          )}
        </div>
        <p className="mt-0.5 text-xs text-stone-500 text-pretty">{hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-150',
          checked ? 'bg-emerald-800' : 'bg-stone-300',
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'size-5 rounded-full bg-white shadow-xs transition-transform duration-150',
            checked ? 'translate-x-5' : 'translate-x-0',
          )}
        />
      </button>
    </div>
  );
}

interface SegmentedRowProps<T extends string | number> {
  readonly label: string;
  readonly hint: string;
  readonly helpTitle?: string;
  readonly helpDescription?: string;
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly disabledValues?: readonly T[];
  readonly value: T;
  readonly onChange: (value: T) => void;
}

function SegmentedRow<T extends string | number>({
  label,
  hint,
  helpTitle,
  helpDescription,
  options,
  disabledValues,
  value,
  onChange,
}: SegmentedRowProps<T>) {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center text-sm font-medium text-stone-900">
          <span>{label}</span>
          {helpTitle !== undefined && helpDescription !== undefined && (
            <HelpTip title={helpTitle} description={helpDescription} />
          )}
        </div>
        <p className="mt-0.5 text-xs text-stone-500 text-pretty">{hint}</p>
      </div>
      <div
        role="group"
        aria-label={label}
        className="flex shrink-0 rounded-lg bg-stone-100 p-0.5 text-xs font-semibold tabular-nums"
      >
        {options.map((opt) => {
          const active = value === opt.value;
          const isDisabled = disabledValues?.includes(opt.value) ?? false;
          return (
            <button
              key={String(opt.value)}
              type="button"
              disabled={isDisabled}
              aria-pressed={active}
              onClick={() => onChange(opt.value)}
              className={cn(
                'min-h-8 rounded-md px-2.5 transition-colors duration-150',
                active
                  ? 'bg-white text-stone-900 shadow-xs'
                  : isDisabled
                    ? 'cursor-not-allowed text-stone-300'
                    : 'text-stone-500 hover:text-stone-800',
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
