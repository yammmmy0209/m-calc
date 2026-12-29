import { RULE_PRESETS, type RuleConfig } from '@mahjong/mahjong-core';
import { MODEL_VERSIONS } from '@mahjong/model-assets';

export interface SettingsModalProps {
  readonly open: boolean;
  readonly rule: RuleConfig;
  readonly onChange: (next: RuleConfig) => void;
  readonly onClose: () => void;
}

/**
 * ルール設定・ワンタッププリセット・CC BY 4.0 ライセンス表示モーダル
 */
export function SettingsModal({
  open,
  rule,
  onChange,
  onClose,
}: SettingsModalProps) {
  if (!open) {
    return null;
  }

  const update = <K extends keyof RuleConfig>(key: K, value: RuleConfig[K]) => {
    onChange({ ...rule, [key]: value });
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
          <h2 className="text-lg font-bold text-slate-900">ルール設定・アプリ情報</h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 rounded-full bg-slate-100 px-3.5 text-sm font-bold text-slate-700"
          >
            閉じる
          </button>
        </div>

        {/* ワンタッププリセット */}
        <div className="mb-5">
          <p className="mb-2 text-xs font-bold text-slate-500">
            かんたんプリセット（おすすめ）
          </p>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onChange({ ...RULE_PRESETS.standard4p })}
              className="min-h-12 rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-bold text-slate-800 hover:border-emerald-500"
            >
              標準（四麻）
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...RULE_PRESETS.mLeague4p })}
              className="min-h-12 rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-bold text-slate-800 hover:border-emerald-500"
            >
              Mリーグ風
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...RULE_PRESETS.standard3p })}
              className="min-h-12 rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-bold text-slate-800 hover:border-emerald-500"
            >
              標準（三麻）
            </button>
          </div>
        </div>

        {/* 詳細ルール設定 */}
        <div className="space-y-3 border-t border-slate-200 pt-4 text-sm">
          <p className="text-xs font-bold text-slate-500">詳細ローカルルール</p>

          <ToggleRow
            label="切り上げ満貫"
            hint="30符4翻・60符3翻を満貫（8,000/12,000点）にする"
            checked={rule.kiriageMangan}
            onChange={(v) => update('kiriageMangan', v)}
          />
          <ToggleRow
            label="赤ドラ"
            hint="赤五萬・赤五筒・赤五索を各 1 翻として数える"
            checked={rule.redDora}
            onChange={(v) => update('redDora', v)}
          />
          <ToggleRow
            label="食いタン（鳴きタンヤオ）"
            hint="ポン・チーをしていてもタンヤオを認める"
            checked={rule.kuitan}
            onChange={(v) => update('kuitan', v)}
          />

          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5">
            <div>
              <div className="font-semibold text-slate-800">連風牌の雀頭</div>
              <div className="text-xs text-slate-500">東場の親の「東」頭など</div>
            </div>
            <div className="flex rounded-lg bg-slate-200 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => update('doubleWindPairFu', 4)}
                className={`rounded-md px-2.5 py-1.5 ${
                  rule.doubleWindPairFu === 4
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600'
                }`}
              >
                4符
              </button>
              <button
                type="button"
                onClick={() => update('doubleWindPairFu', 2)}
                className={`rounded-md px-2.5 py-1.5 ${
                  rule.doubleWindPairFu === 2
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600'
                }`}
              >
                2符
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5">
            <div>
              <div className="font-semibold text-slate-800">食い平和形ロン</div>
              <div className="text-xs text-slate-500">鳴きあり 0 符ベースの符扱い</div>
            </div>
            <div className="flex rounded-lg bg-slate-200 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => update('openPinfuRonFu', 30)}
                className={`rounded-md px-2.5 py-1.5 ${
                  rule.openPinfuRonFu === 30
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600'
                }`}
              >
                30符
              </button>
              <button
                type="button"
                onClick={() => update('openPinfuRonFu', 20)}
                className={`rounded-md px-2.5 py-1.5 ${
                  rule.openPinfuRonFu === 20
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600'
                }`}
              >
                20符
              </button>
            </div>
          </div>

          <ToggleRow
            label="数え役満（13翻以上）"
            hint="13翻以上を役満として計算する"
            checked={rule.kazoeYakuman}
            onChange={(v) => update('kazoeYakuman', v)}
          />
          <ToggleRow
            label="ダブル役満"
            hint="四暗刻単騎・純正九蓮・国士13面・大四喜を2倍にする"
            checked={rule.doubleYakuman}
            onChange={(v) => update('doubleYakuman', v)}
          />
          <ToggleRow
            label="役満の複合"
            hint="複数の役満が同時に成立したとき合算する"
            checked={rule.multipleYakuman}
            onChange={(v) => update('multipleYakuman', v)}
          />

          {rule.playerCount === 3 && (
            <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3">
              <p className="text-xs font-bold text-emerald-900">三人打ち専用設定</p>
              <ToggleRow
                label="ツモ損あり"
                hint="ON: 四麻と同じ各家額を2人から徴収 / OFF: 折半上乗せ"
                checked={rule.sanmaTsumoLoss}
                onChange={(v) => update('sanmaTsumoLoss', v)}
              />
              <div className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2">
                <span className="font-semibold text-slate-800">1本場の点数</span>
                <div className="flex rounded-lg bg-slate-200 p-0.5 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => update('honbaPoints', 300)}
                    className={`rounded-md px-2.5 py-1.5 ${
                      rule.honbaPoints === 300
                        ? 'bg-emerald-700 text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    300点
                  </button>
                  <button
                    type="button"
                    onClick={() => update('honbaPoints', 200)}
                    className={`rounded-md px-2.5 py-1.5 ${
                      rule.honbaPoints === 200
                        ? 'bg-emerald-700 text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    200点
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ライセンス・帰属表示（CC BY 4.0 必須） */}
        <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
          <p className="font-bold text-slate-800">データセット・ライセンス帰属表示</p>
          <p className="mt-1">
            牌認識モデルは以下の公開データセットを利用しています（プライバシー保護のため撮影画像は端末内のみで処理され、外部送信されません）。
          </p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
            <li>
              データセット: <span className="font-semibold">{attribution.datasetName}</span> ({attribution.datasetVersion})
            </li>
            <li>作者: {attribution.author}</li>
            <li>
              ライセンス: <span className="font-semibold">{attribution.license}</span>
            </li>
            <li className="break-all">URL: {attribution.url}</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

interface ToggleRowProps {
  readonly label: string;
  readonly hint: string;
  readonly checked: boolean;
  readonly onChange: (value: boolean) => void;
}

function ToggleRow({ label, hint, checked, onChange }: ToggleRowProps) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5">
      <div>
        <div className="font-semibold text-slate-800">{label}</div>
        <div className="text-xs text-slate-500">{hint}</div>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-5 w-5 accent-emerald-700"
      />
    </label>
  );
}
