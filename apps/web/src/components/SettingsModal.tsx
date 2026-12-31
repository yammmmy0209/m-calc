import {
  DEFAULT_RULE_CONFIG,
  RULE_PRESETS,
  type RuleConfig,
} from '@mahjong/mahjong-core';
import { MODEL_VERSIONS } from '@mahjong/model-assets';
import { useState } from 'react';
import {
  clearAllModelCaches,
  type ModelCacheState,
} from '../adapters/modelCacheAdapter.js';
import { HelpTip } from './HelpTip.js';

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

  if (!open) {
    return null;
  }

  const update = <K extends keyof RuleConfig>(key: K, value: RuleConfig[K]) => {
    onChange({ ...rule, [key]: value });
  };

  const handleClearCache = async () => {
    await clearAllModelCaches();
    setCacheMessage('保存済み AI モデルキャッシュをクリアしました。');
    onRecheckCache?.();
  };

  const { attribution } = MODEL_VERSIONS;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="ルール設定とアプリ情報"
    >
      <div className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              ルール設定・アプリ情報
            </h2>
            <p className="text-[11px] text-slate-500">
              変更は自動保存され、計算結果にもすぐ反映されます
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 rounded-full bg-slate-100 px-3.5 text-sm font-bold text-slate-700 hover:bg-slate-200"
          >
            閉じる
          </button>
        </div>

        {/* ワンタッププリセット（標準 / フリー雀荘 / Mリーグ風 / 三麻） */}
        <section className="mb-5" aria-label="ルールプリセット">
          <p className="mb-2 text-xs font-bold text-slate-500">
            かんたんプリセット（標準・フリー雀荘切替）
          </p>
          <div className="grid grid-cols-2 gap-2">
            {SETTINGS_RULE_PRESETS.map((preset) => {
              const active = isSameRuleConfig(rule, preset.config);
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChange({ ...preset.config })}
                  className={`rounded-2xl border p-2.5 text-left transition ${
                    active
                      ? 'border-emerald-600 bg-emerald-50 shadow-sm'
                      : 'border-slate-200 bg-slate-50 hover:border-emerald-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-extrabold text-slate-900">
                      {preset.label}
                    </span>
                    {active && (
                      <span className="rounded-full bg-emerald-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        適用中
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-600">
                    {preset.summary}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* 詳細ローカルルール設定（全 RuleConfig 11 項目） */}
        <section
          className="space-y-2.5 border-t border-slate-200 pt-4 text-sm"
          aria-label="詳細ローカルルール"
        >
          <p className="text-xs font-bold text-slate-500">
            詳細ローカルルール（全項目カスタマイズ）
          </p>

          {/* 1. ゲーム形式（四麻 / 三麻） */}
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

          {/* 2. 切り上げ満貫 */}
          <ToggleRow
            label="切り上げ満貫"
            hint="30符4翻（子7,700→8,000点）・60符3翻を満貫に繰り上げる"
            helpTitle="切り上げ満貫とは？"
            helpDescription="通常は 30符4翻＝子ロン 7,700点・親ロン 11,600点ですが、切り上げ満貫 ON では満貫（8,000点 / 12,000点）として計算します。Mリーグや多くのフリー雀荘で採用されています。"
            checked={rule.kiriageMangan}
            onChange={(v) => update('kiriageMangan', v)}
          />

          {/* 3. 赤ドラ */}
          <ToggleRow
            label="赤ドラ"
            hint="赤い 5（赤五萬・赤五筒・赤五索）を各 ＋1 翻として数える"
            checked={rule.redDora}
            onChange={(v) => update('redDora', v)}
          />

          {/* 4. 食いタン */}
          <ToggleRow
            label="食いタン（鳴きタンヤオ）"
            hint="ポン・チーをしていても 2〜8 だけのタンヤオを認める"
            checked={rule.kuitan}
            onChange={(v) => update('kuitan', v)}
          />

          {/* 5. 連風牌の雀頭 */}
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

          {/* 6. 食い平和形ロン */}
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

          {/* 7. 数え役満 */}
          <ToggleRow
            label="数え役満（13翻以上）"
            hint="ON: 13翻以上を役満にする / OFF: 三倍満止まり"
            checked={rule.kazoeYakuman}
            onChange={(v) => update('kazoeYakuman', v)}
          />

          {/* 8. ダブル役満 */}
          <ToggleRow
            label="ダブル役満"
            hint="純正九蓮・四暗刻単騎・国士13面・大四喜を 2 倍役満にする"
            checked={rule.doubleYakuman}
            onChange={(v) => update('doubleYakuman', v)}
          />

          {/* 9. 役満の複合 */}
          <ToggleRow
            label="役満の複合"
            hint="複数の役満が同時に成立したとき合算する（OFF はシングル上限）"
            checked={rule.multipleYakuman}
            onChange={(v) => update('multipleYakuman', v)}
          />

          {/* 10 & 11. 三人打ち・本場関連設定 */}
          <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-emerald-900">
                三人打ち・本場の設定
              </p>
              {rule.playerCount === 4 && (
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-slate-500">
                  ツモ損は三麻時に適用
                </span>
              )}
            </div>

            <ToggleRow
              label="三麻ツモ損あり"
              hint="ON: 四麻と同じ各家額を 2 人から徴収 / OFF: 折半して上乗せ"
              helpTitle="三麻のツモ損とは？"
              helpDescription="三人打ちでツモあがりしたとき、いない北家の分の点数を減るままにするのが「ツモ損あり」、残りの 2 人で分け合って払うのが「ツモ損なし」です。"
              checked={rule.sanmaTsumoLoss}
              onChange={(v) => update('sanmaTsumoLoss', v)}
            />

            <SegmentedRow
              label="1 本場の点数"
              hint="連荘や流局で増える 1 本場あたりの加算点（標準 300 点）"
              options={[
                { value: 300 as const, label: '300点' },
                { value: 200 as const, label: '200点' },
              ]}
              value={rule.honbaPoints}
              onChange={(v) => update('honbaPoints', v)}
            />
          </div>
        </section>

        {/* このアプリについて / ライセンス（CC BY 4.0 帰属表記・PWA キャッシュ情報） */}
        <section
          className="mt-5 space-y-3 border-t border-slate-200 pt-4 text-xs leading-relaxed text-slate-600"
          aria-label="このアプリについてとライセンス"
        >
          <h3 className="text-sm font-extrabold text-slate-900">
            このアプリについて / ライセンス
          </h3>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="font-bold text-slate-800">プライバシー・オフライン対応</p>
            <p className="mt-1">
              撮影した手牌画像や点数計算はすべてお使いの端末内（ブラウザ内）だけで完結し、外部サーバーへ送信されません。PWA としてホーム画面に追加するとオフラインでも利用できます。
            </p>
            {modelCacheState !== undefined && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2">
                <div>
                  <p className="font-bold text-slate-800">
                    モデル定義:{' '}
                    {modelCacheState.modelVersion.startsWith('v')
                      ? modelCacheState.modelVersion
                      : `v${modelCacheState.modelVersion}`}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {modelCacheState.message}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleClearCache()}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                >
                  キャッシュ再確認
                </button>
              </div>
            )}
            {cacheMessage !== null && (
              <p className="mt-1.5 text-[11px] font-semibold text-emerald-800">
                {cacheMessage}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="font-bold text-slate-800">
              データセット・ライセンス帰属表記（{attribution.license}）
            </p>
            <p className="mt-1">
              本アプリの麻雀牌認識モデルは、以下の公開データセットを利用して学習しています。
            </p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>
                データセット:{' '}
                <span className="font-semibold text-slate-800">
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
                  className="font-semibold text-emerald-800 underline"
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
                  className="text-emerald-800 underline"
                >
                  {attribution.url}
                </a>
              </li>
            </ul>
          </div>
        </section>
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
    <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="flex items-center font-semibold text-slate-800">
          <span>{label}</span>
          {helpTitle !== undefined && helpDescription !== undefined && (
            <HelpTip title={helpTitle} description={helpDescription} />
          )}
        </div>
        <div className="text-xs text-slate-500">{hint}</div>
      </div>
      <label className="flex shrink-0 cursor-pointer items-center gap-1.5">
        <span className="text-xs font-bold text-slate-600">
          {checked ? 'ON' : 'OFF'}
        </span>
        <input
          type="checkbox"
          aria-label={label}
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="h-5 w-5 accent-emerald-700"
        />
      </label>
    </div>
  );
}

interface SegmentedRowProps<T extends string | number> {
  readonly label: string;
  readonly hint: string;
  readonly helpTitle?: string;
  readonly helpDescription?: string;
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly value: T;
  readonly onChange: (value: T) => void;
}

function SegmentedRow<T extends string | number>({
  label,
  hint,
  helpTitle,
  helpDescription,
  options,
  value,
  onChange,
}: SegmentedRowProps<T>) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="flex items-center font-semibold text-slate-800">
          <span>{label}</span>
          {helpTitle !== undefined && helpDescription !== undefined && (
            <HelpTip title={helpTitle} description={helpDescription} />
          )}
        </div>
        <div className="text-xs text-slate-500">{hint}</div>
      </div>
      <div
        role="group"
        aria-label={label}
        className="flex shrink-0 rounded-lg bg-slate-200 p-0.5 text-xs font-bold"
      >
        {options.map((opt) => (
          <button
            key={String(opt.value)}
            type="button"
            aria-pressed={value === opt.value}
            onClick={() => onChange(opt.value)}
            className={`rounded-md px-2.5 py-1.5 transition ${
              value === opt.value
                ? 'bg-emerald-700 text-white shadow-sm'
                : 'text-slate-600'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}
