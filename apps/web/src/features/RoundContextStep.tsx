import {
  getDoraTileFromIndicator,
  getTileName,
  normalizeTile,
  type RiichiState,
  type RuleConfig,
  type TileCode,
  type Wind,
} from '@mahjong/mahjong-core';
import { useState } from 'react';
import { HelpTip } from '../components/HelpTip.js';
import { MahjongTile } from '../components/MahjongTile.js';
import { TilePickerSheet } from '../components/TilePickerSheet.js';
import {
  collectEditableTileCodes,
  getMissingRoundContextLabels,
  type DraftRoundContext,
  type EditableHandState,
} from '../types/handEditor.js';

export interface RoundContextStepProps {
  readonly hand: EditableHandState;
  readonly draft: DraftRoundContext;
  readonly rule: RuleConfig;
  readonly onChangeHand: (next: EditableHandState) => void;
  readonly onChangeDraft: (next: DraftRoundContext) => void;
  readonly onBack: () => void;
  readonly onCalculate: () => void;
}

const WINDS: readonly { readonly value: Wind; readonly label: string }[] = [
  { value: 'east', label: '東' },
  { value: 'south', label: '南' },
  { value: 'west', label: '西' },
  { value: 'north', label: '北' },
];

/**
 * Step 3: 場況の明示選択（必須項目ガード）＋ ドラ表示牌／裏ドラ／三麻抜きドラ入力画面
 */
export function RoundContextStep({
  hand,
  draft,
  rule,
  onChangeHand,
  onChangeDraft,
  onBack,
  onCalculate,
}: RoundContextStepProps) {
  const [doraPickerKind, setDoraPickerKind] = useState<'omote' | 'ura' | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);

  const hasOpenMeld = hand.melds.some((m) => m.type !== 'ankan');
  const isRiichiSelected =
    draft.riichi === 'riichi' || draft.riichi === 'double_riichi';

  const missingLabels = getMissingRoundContextLabels(draft);
  const canCalculate = missingLabels.length === 0;

  // 手牌中の基準牌カウント（実ドラの所持枚数をリアルタイム表示する用）
  const allTiles = collectEditableTileCodes(hand);
  const baseCounts = new Map<string, number>();
  for (const t of allTiles) {
    const base = normalizeTile(t);
    baseCounts.set(base, (baseCounts.get(base) ?? 0) + 1);
  }
  if (rule.playerCount === 3 && hand.kitaCount > 0) {
    baseCounts.set('4z', (baseCounts.get('4z') ?? 0) + hand.kitaCount);
  }

  const handleSelectDealer = (isDealer: boolean) => {
    onChangeDraft({
      ...draft,
      isDealer,
      // 親を選んだ場合は自風を自動で「東」にセット（SPEC §3.1 準拠）
      seatWind: isDealer ? 'east' : draft.seatWind === 'east' ? null : draft.seatWind,
    });
  };

  const handleSelectRiichi = (riichi: RiichiState) => {
    onChangeDraft({
      ...draft,
      riichi,
      ippatsu: riichi === 'none' ? false : draft.ippatsu,
    });
    if (riichi === 'none' && hand.uraDoraIndicators.length > 0) {
      onChangeHand({ ...hand, uraDoraIndicators: [] });
    }
  };

  const handleAddDoraIndicator = (tile: TileCode) => {
    if (doraPickerKind === 'omote') {
      if (hand.doraIndicators.length < 5) {
        onChangeHand({
          ...hand,
          doraIndicators: [...hand.doraIndicators, tile],
        });
      }
    } else if (doraPickerKind === 'ura') {
      if (hand.uraDoraIndicators.length < 5) {
        onChangeHand({
          ...hand,
          uraDoraIndicators: [...hand.uraDoraIndicators, tile],
        });
      }
    }
    setDoraPickerKind(null);
  };

  const handleRemoveDoraIndicator = (kind: 'omote' | 'ura', index: number) => {
    if (kind === 'omote') {
      onChangeHand({
        ...hand,
        doraIndicators: hand.doraIndicators.filter((_, i) => i !== index),
      });
    } else {
      onChangeHand({
        ...hand,
        uraDoraIndicators: hand.uraDoraIndicators.filter((_, i) => i !== index),
      });
    }
  };

  const availableSeatWinds = WINDS.filter((w) => {
    if (draft.isDealer === true) {
      return w.value === 'east';
    }
    if (draft.isDealer === false && w.value === 'east') {
      return false;
    }
    if (rule.playerCount === 3 && w.value === 'north') {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div>
        <span className="text-xs font-bold text-emerald-700">STEP 3 / 4</span>
        <h2 className="text-lg font-extrabold text-slate-900">
          あがり方・場況・ドラの入力
        </h2>
        <p className="mt-0.5 text-xs text-slate-600">
          下の必須項目を順番にタップしてください。すべて選ぶと点数が計算できます。
        </p>
      </div>

      {/* 1. あなたは？ */}
      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-2.5 flex items-center">
          <span className="mr-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
            必須 1
          </span>
          <h3 className="text-sm font-bold text-slate-900">あなたは？</h3>
          <HelpTip
            title="親（東家）と子"
            description="東家（親）はあがったときの点数が子の 1.5 倍になります。親を選ぶと自分の風も自動で「東」になります。"
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <SelectButton
            selected={draft.isDealer === true}
            onClick={() => handleSelectDealer(true)}
            title="親（東家）"
            subtitle="点数が 1.5 倍"
          />
          <SelectButton
            selected={draft.isDealer === false}
            onClick={() => handleSelectDealer(false)}
            title="子"
            subtitle="南・西・北家"
          />
        </div>
      </section>

      {/* 2. あがり方は？ */}
      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-2.5 flex items-center">
          <span className="mr-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
            必須 2
          </span>
          <h3 className="text-sm font-bold text-slate-900">あがり方は？</h3>
          <HelpTip
            title="ツモとロン"
            description="ツモは自分で山から引いてあがること（全員から少しずつもらう）。ロンは相手が捨てた牌であがること（その人 1 人からもらう）です。"
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <SelectButton
            selected={draft.winType === 'tsumo'}
            onClick={() => onChangeDraft({ ...draft, winType: 'tsumo' })}
            title="ツモ"
            subtitle="自分で引いた"
          />
          <SelectButton
            selected={draft.winType === 'ron'}
            onClick={() => onChangeDraft({ ...draft, winType: 'ron' })}
            title="ロン"
            subtitle="相手から出た"
          />
        </div>
      </section>

      {/* 3. リーチしましたか？ */}
      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-2.5 flex items-center">
          <span className="mr-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
            必須 3
          </span>
          <h3 className="text-sm font-bold text-slate-900">リーチしましたか？</h3>
          <HelpTip
            title="リーチ・一発"
            description="鳴いていない（門前）ときに 1,000 点棒を出して宣言する役です。宣言後 1 巡以内にあがると「一発」がつきます。"
          />
        </div>
        {hasOpenMeld && (
          <p className="mb-2 rounded-xl bg-slate-100 px-3 py-1.5 text-xs text-slate-600">
            鳴きがあるためリーチはできません。「していない」を選んでください。
          </p>
        )}
        <div className="grid grid-cols-3 gap-2">
          <SelectButton
            selected={draft.riichi === 'none'}
            onClick={() => handleSelectRiichi('none')}
            title="していない"
          />
          <SelectButton
            selected={draft.riichi === 'riichi'}
            disabled={hasOpenMeld}
            onClick={() => handleSelectRiichi('riichi')}
            title="リーチ"
          />
          <SelectButton
            selected={draft.riichi === 'double_riichi'}
            disabled={hasOpenMeld}
            onClick={() => handleSelectRiichi('double_riichi')}
            title="Wリーチ"
          />
        </div>

        {/* リーチ選択時のみ一発トグルを表示 */}
        {isRiichiSelected && (
          <label className="mt-3 flex min-h-11 cursor-pointer items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2">
            <div>
              <span className="text-sm font-bold text-emerald-950">一発（イッパツ）</span>
              <span className="block text-[11px] text-emerald-800">
                リーチ後 1 巡以内に鳴きが入らずあがった（+1 翻）
              </span>
            </div>
            <input
              type="checkbox"
              checked={draft.ippatsu}
              onChange={(e) =>
                onChangeDraft({ ...draft, ippatsu: e.target.checked })
              }
              className="h-5 w-5 accent-emerald-700"
            />
          </label>
        )}
      </section>

      {/* 4. 今の場と自分の風 */}
      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center">
          <span className="mr-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
            必須 4
          </span>
          <h3 className="text-sm font-bold text-slate-900">今の場と自分の風</h3>
          <HelpTip
            title="場風（バカゼ）と自風（ジカゼ）"
            description="東場（東1〜4局）なら場風は「東」、南場なら「南」です。自分の風（座っている方角）の牌を 3 枚集めると役になります。"
          />
        </div>

        <div className="space-y-3">
          <div>
            <p className="mb-1.5 text-xs font-bold text-slate-600">
              場風（いま東場？南場？）
            </p>
            <div className="grid grid-cols-4 gap-2">
              {WINDS.map((w) => (
                <button
                  key={`round-${w.value}`}
                  type="button"
                  onClick={() => onChangeDraft({ ...draft, roundWind: w.value })}
                  className={`min-h-11 rounded-xl border text-base font-extrabold transition ${
                    draft.roundWind === w.value
                      ? 'border-emerald-700 bg-emerald-700 text-white shadow'
                      : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-emerald-400'
                  }`}
                >
                  {w.label}場
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-bold text-slate-600">
              自分の風（座り位置）
              {draft.isDealer === true && (
                <span className="ml-1 font-normal text-emerald-700">
                  ※親のため自動で「東」です
                </span>
              )}
            </p>
            <div className="grid grid-cols-4 gap-2">
              {WINDS.map((w) => {
                const allowed = availableSeatWinds.some((a) => a.value === w.value);
                return (
                  <button
                    key={`seat-${w.value}`}
                    type="button"
                    disabled={!allowed}
                    onClick={() => onChangeDraft({ ...draft, seatWind: w.value })}
                    className={`min-h-11 rounded-xl border text-base font-extrabold transition ${
                      draft.seatWind === w.value
                        ? 'border-emerald-700 bg-emerald-700 text-white shadow'
                        : allowed
                          ? 'border-slate-200 bg-slate-50 text-slate-800 hover:border-emerald-400'
                          : 'cursor-not-allowed border-slate-100 bg-slate-100 text-slate-300'
                    }`}
                  >
                    {w.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* ドラ表示牌ピッカー（丸投げ自動カウント） */}
      <section className="rounded-3xl border border-emerald-200 bg-white p-4 shadow-sm">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center">
            <h3 className="text-sm font-bold text-slate-900">
              ドラ表示牌（めくられている牌）
            </h3>
            <HelpTip
              title="ドラ表示牌とは？"
              description="卓の王牌でめくられている牌をそのまま選んでください。「次の牌がドラ」という計算はアプリが自動で行います。"
            />
          </div>
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
            自動計算
          </span>
        </div>

        <p className="mb-3 text-xs leading-relaxed text-slate-600">
          卓上に見えている<strong>ドラ表示牌</strong>をそのまま選ぶと、実際のドラと手牌の枚数を自動で数えます
          {rule.playerCount === 3 && (
            <span className="font-bold text-emerald-800">
              （三麻ルール：一萬表示 → 九萬がドラに自動対応）
            </span>
          )}
          。
        </p>

        {/* 表ドラ表示牌リスト */}
        <div className="space-y-2">
          {hand.doraIndicators.map((indicator, idx) => {
            const actualDora = getDoraTileFromIndicator(indicator, rule.playerCount);
            const hitCount = baseCounts.get(actualDora) ?? 0;
            return (
              <div
                key={`omote-${idx}-${indicator}`}
                className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 px-3 py-2"
              >
                <div className="flex items-center gap-2">
                  <div className="text-center">
                    <span className="mb-0.5 block text-[10px] font-bold text-slate-500">
                      表示牌
                    </span>
                    <MahjongTile tile={indicator} size="xs" />
                  </div>
                  <span className="text-sm font-extrabold text-emerald-700">→</span>
                  <div className="text-center">
                    <span className="mb-0.5 block text-[10px] font-bold text-emerald-800">
                      実際のドラ
                    </span>
                    <MahjongTile tile={actualDora} size="xs" />
                  </div>
                  <div className="ml-1 text-xs">
                    <p className="font-bold text-slate-900">
                      実ドラ：{getTileName(actualDora)}
                    </p>
                    <p className="font-semibold text-emerald-800">
                      手牌に {hitCount} 枚
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveDoraIndicator('omote', idx)}
                  aria-label="このドラ表示牌を削除"
                  className="min-h-9 min-w-9 rounded-full bg-white text-xs font-bold text-slate-500 shadow-sm"
                >
                  ×
                </button>
              </div>
            );
          })}

          {hand.doraIndicators.length < 5 && (
            <button
              type="button"
              onClick={() => setDoraPickerKind('omote')}
              className="w-full min-h-11 rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50/40 text-sm font-bold text-emerald-900 transition hover:bg-emerald-50 active:scale-[0.98]"
            >
              ＋ 表ドラ表示牌を選ぶ（{hand.doraIndicators.length} / 5）
            </button>
          )}
        </div>

        {/* 裏ドラ表示牌（リーチ時のみ展開） */}
        {isRiichiSelected && (
          <div className="mt-4 border-t border-slate-200 pt-3.5">
            <p className="mb-2 text-xs font-bold text-slate-800">
              裏ドラ表示牌（リーチであがったとき）
            </p>
            <div className="space-y-2">
              {hand.uraDoraIndicators.map((indicator, idx) => {
                const actualDora = getDoraTileFromIndicator(
                  indicator,
                  rule.playerCount,
                );
                const hitCount = baseCounts.get(actualDora) ?? 0;
                return (
                  <div
                    key={`ura-${idx}-${indicator}`}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/60 px-3 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <MahjongTile tile={indicator} size="xs" />
                      <span className="text-sm font-extrabold text-indigo-700">→</span>
                      <MahjongTile tile={actualDora} size="xs" />
                      <div className="ml-1 text-xs">
                        <p className="font-bold text-slate-900">
                          裏ドラ：{getTileName(actualDora)}
                        </p>
                        <p className="font-semibold text-indigo-800">
                          手牌に {hitCount} 枚
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveDoraIndicator('ura', idx)}
                      aria-label="この裏ドラ表示牌を削除"
                      className="min-h-9 min-w-9 rounded-full bg-white text-xs font-bold text-slate-500 shadow-sm"
                    >
                      ×
                    </button>
                  </div>
                );
              })}
              {hand.uraDoraIndicators.length < 5 && (
                <button
                  type="button"
                  onClick={() => setDoraPickerKind('ura')}
                  className="w-full min-h-11 rounded-2xl border-2 border-dashed border-indigo-300 bg-indigo-50/40 text-sm font-bold text-indigo-900"
                >
                  ＋ 裏ドラ表示牌を選ぶ（{hand.uraDoraIndicators.length} / 5）
                </button>
              )}
            </div>
          </div>
        )}

        {/* 三麻モード専用：抜きドラ（北）カウンター */}
        {rule.playerCount === 3 && (
          <div className="mt-4 flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 py-3">
            <div>
              <div className="flex items-center">
                <span className="text-sm font-bold text-amber-950">
                  抜きドラ（北）
                </span>
                <HelpTip
                  title="三人打ちの抜きドラ（北抜き）"
                  description="手牌の「北」を脇に抜いた枚数です。1 枚につきドラ +1 翻になりますが、役なしの代わりにはなりません。"
                />
              </div>
              <p className="text-xs text-amber-800">抜いた北の枚数（0〜4 枚）</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="抜きドラを1枚減らす"
                onClick={() =>
                  onChangeHand({
                    ...hand,
                    kitaCount: Math.max(0, hand.kitaCount - 1),
                  })
                }
                disabled={hand.kitaCount <= 0}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-300 bg-white text-lg font-extrabold text-amber-950 disabled:opacity-40"
              >
                −
              </button>
              <span
                data-testid="kita-count"
                className="w-8 text-center text-base font-extrabold text-amber-950"
              >
                {hand.kitaCount}
              </span>
              <button
                type="button"
                aria-label="抜きドラを1枚増やす"
                onClick={() =>
                  onChangeHand({
                    ...hand,
                    kitaCount: Math.min(4, hand.kitaCount + 1),
                  })
                }
                disabled={hand.kitaCount >= 4}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-300 bg-white text-lg font-extrabold text-amber-950 disabled:opacity-40"
              >
                ＋
              </button>
            </div>
          </div>
        )}
      </section>

      {/* オプション（本場・リーチ棒・特殊状況）折りたたみ */}
      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
        <button
          type="button"
          onClick={() => setOptionsOpen((prev) => !prev)}
          className="flex w-full items-center justify-between text-left"
        >
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              その他の状況（本場・リーチ棒・特殊役）
            </h3>
            <p className="text-xs text-slate-500">
              {draft.honba > 0 || draft.riichiSticks > 0
                ? `${draft.honba}本場 / リーチ棒 ${draft.riichiSticks}本`
                : '必要なときだけ開いてください（初期値は 0）'}
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
            {optionsOpen ? '閉じる' : '開く'}
          </span>
        </button>

        {optionsOpen && (
          <div className="mt-4 space-y-3 border-t border-slate-100 pt-3">
            <CounterRow
              label="本場（連荘・流局の積み棒）"
              helpTitle="本場（ホンバ）とは？"
              helpDesc={`親が連荘したり流局した回数です。1 本場ごとに +${rule.honbaPoints} 点が上乗せされます。`}
              value={draft.honba}
              unit="本場"
              onChange={(v) => onChangeDraft({ ...draft, honba: v })}
            />
            <CounterRow
              label="場に出ているリーチ棒（供託）"
              helpTitle="供託リーチ棒とは？"
              helpDesc="卓の中央に出ている 1,000 点棒の本数です。あがった人がすべて総取りします。"
              value={draft.riichiSticks}
              unit="本"
              onChange={(v) => onChangeDraft({ ...draft, riichiSticks: v })}
            />

            <div className="pt-1">
              <p className="mb-2 text-xs font-bold text-slate-600">特殊な状況</p>
              <div className="grid grid-cols-2 gap-2">
                {draft.winType === 'tsumo' && (
                  <>
                    <CheckChip
                      label="嶺上開花（カン直後ツモ）"
                      checked={draft.rinshan}
                      onChange={(v) => onChangeDraft({ ...draft, rinshan: v })}
                    />
                    <CheckChip
                      label="海底摸月（最後の1牌ツモ）"
                      checked={draft.haitei}
                      onChange={(v) => onChangeDraft({ ...draft, haitei: v })}
                    />
                    {draft.isDealer === true && (
                      <CheckChip
                        label="天和（親の配牌あがり）"
                        checked={draft.tenhou}
                        onChange={(v) => onChangeDraft({ ...draft, tenhou: v })}
                      />
                    )}
                    {draft.isDealer === false && (
                      <CheckChip
                        label="地和（子の第1ツモあがり）"
                        checked={draft.chiihou}
                        onChange={(v) => onChangeDraft({ ...draft, chiihou: v })}
                      />
                    )}
                  </>
                )}
                {draft.winType === 'ron' && (
                  <>
                    <CheckChip
                      label="槍槓（相手の加槓をロン）"
                      checked={draft.chankan}
                      onChange={(v) => onChangeDraft({ ...draft, chankan: v })}
                    />
                    <CheckChip
                      label="河底撈魚（最後の捨て牌ロン）"
                      checked={draft.houtei}
                      onChange={(v) => onChangeDraft({ ...draft, houtei: v })}
                    />
                  </>
                )}
                {draft.winType === null && (
                  <p className="col-span-2 text-xs text-slate-500">
                    先に「ツモ / ロン」を選ぶと該当する特殊状況が表示されます。
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 必須項目未選択ガード案内 */}
      {!canCalculate && (
        <div
          role="status"
          className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <p className="font-bold">
            あと {missingLabels.length} 項目選ぶと点数を計算できます（未選択項目あり）
          </p>
          <p className="mt-1 text-amber-800">
            未選択：{missingLabels.join(' ／ ')}
          </p>
        </div>
      )}

      {/* 下部アクションボタン */}
      <div className="flex gap-2.5 pt-1">
        <button
          type="button"
          onClick={onBack}
          className="min-h-12 rounded-2xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700"
        >
          手牌に戻る
        </button>
        <button
          type="button"
          onClick={onCalculate}
          disabled={!canCalculate}
          className="flex-1 min-h-12 rounded-2xl bg-emerald-700 px-4 text-base font-bold text-white shadow transition hover:bg-emerald-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
        >
          点数を計算する
        </button>
      </div>

      {/* ドラ表示牌ピッカー */}
      <TilePickerSheet
        open={doraPickerKind !== null}
        title={
          doraPickerKind === 'ura'
            ? '裏ドラ表示牌を選ぶ'
            : '表ドラ表示牌を選ぶ'
        }
        subtitle="卓上でめくられている牌そのものをタップしてください（実際のドラは自動で次の牌になります）"
        playerCount={rule.playerCount}
        includeRedTiles={false}
        onSelect={handleAddDoraIndicator}
        onClose={() => setDoraPickerKind(null)}
      />
    </div>
  );
}

interface SelectButtonProps {
  readonly selected: boolean;
  readonly disabled?: boolean;
  readonly title: string;
  readonly subtitle?: string;
  readonly onClick: () => void;
}

function SelectButton({
  selected,
  disabled = false,
  title,
  subtitle,
  onClick,
}: SelectButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`min-h-13 rounded-2xl border px-3 py-2 text-center transition active:scale-[0.98] ${
        selected
          ? 'border-emerald-700 bg-emerald-700 text-white shadow'
          : disabled
            ? 'cursor-not-allowed border-slate-100 bg-slate-100 text-slate-400'
            : 'border-slate-200 bg-slate-50 text-slate-900 hover:border-emerald-400'
      }`}
    >
      <span className="block text-sm font-extrabold">{title}</span>
      {subtitle !== undefined && (
        <span
          className={`mt-0.5 block text-[11px] ${
            selected ? 'text-emerald-100' : 'text-slate-500'
          }`}
        >
          {subtitle}
        </span>
      )}
    </button>
  );
}

interface CounterRowProps {
  readonly label: string;
  readonly helpTitle: string;
  readonly helpDesc: string;
  readonly value: number;
  readonly unit: string;
  readonly onChange: (value: number) => void;
}

function CounterRow({
  label,
  helpTitle,
  helpDesc,
  value,
  unit,
  onChange,
}: CounterRowProps) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 px-3 py-2.5">
      <div className="flex items-center text-xs font-bold text-slate-800">
        <span>{label}</span>
        <HelpTip title={helpTitle} description={helpDesc} />
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={value <= 0}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300 bg-white font-bold text-slate-800 disabled:opacity-40"
        >
          −
        </button>
        <span className="min-w-12 text-center text-xs font-extrabold text-slate-900">
          {value} {unit}
        </span>
        <button
          type="button"
          onClick={() => onChange(value + 1)}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300 bg-white font-bold text-slate-800"
        >
          ＋
        </button>
      </div>
    </div>
  );
}

interface CheckChipProps {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}

function CheckChip({ label, checked, onChange }: CheckChipProps) {
  return (
    <label
      className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs font-bold ${
        checked
          ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
          : 'border-slate-200 bg-slate-50 text-slate-700'
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-emerald-700"
      />
      <span>{label}</span>
    </label>
  );
}
