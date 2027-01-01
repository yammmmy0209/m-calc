import {
  getDoraTileFromIndicator,
  getTileName,
  normalizeTile,
  type RiichiState,
  type RuleConfig,
  type TileCode,
  type Wind,
} from '@mahjong/mahjong-core';
import { useId, useState } from 'react';
import { HelpTip } from '../components/HelpTip.js';
import { MahjongTile } from '../components/MahjongTile.js';
import { TilePickerSheet } from '../components/TilePickerSheet.js';
import {
  collectEditableTileCodes,
  countTotalPhysicalTileUsage,
  getMissingRoundContextLabels,
  toggleSpecialContextFlag,
  type DraftRoundContext,
  type EditableHandState,
} from '../types/handEditor.js';
import { cn } from '../utils/cn.js';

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
  const optionsPanelId = useId();
  const missingHintId = useId();

  const hasOpenMeld = hand.melds.some((m) => m.type !== 'ankan');
  const hasKanMeld = hand.melds.some(
    (m) => m.type === 'minkan' || m.type === 'kakan' || m.type === 'ankan',
  );
  const isRiichiSelected =
    draft.riichi === 'riichi' || draft.riichi === 'double_riichi';
  const canSelectRinshan =
    hasKanMeld || (rule.playerCount === 3 && hand.kitaCount > 0);
  const canSelectBlessing =
    hand.melds.length === 0 &&
    !isRiichiSelected &&
    !(rule.playerCount === 3 && hand.kitaCount > 0);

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

  // 表裏ドラ表示牌・北抜きを含む物理牌 4 枚上限マップ（ドラ表示牌ピッカー・北抜き上限用）
  const totalPhysicalUsage = countTotalPhysicalTileUsage(
    hand,
    rule.playerCount,
  );
  const totalNorthUsed = totalPhysicalUsage.get('4z') ?? 0;

  const handleSelectDealer = (isDealer: boolean) => {
    onChangeDraft({
      ...draft,
      isDealer,
      // 親を選んだ場合は自風を自動で「東」にセット（SPEC §3.1 準拠）
      seatWind: isDealer ? 'east' : draft.seatWind === 'east' ? null : draft.seatWind,
      tenhou: isDealer ? draft.tenhou : false,
      chiihou: isDealer ? false : draft.chiihou,
    });
  };

  const handleSelectWinType = (winType: 'tsumo' | 'ron') => {
    if (winType === 'ron') {
      onChangeDraft({
        ...draft,
        winType: 'ron',
        rinshan: false,
        haitei: false,
        tenhou: false,
        chiihou: false,
      });
    } else {
      onChangeDraft({
        ...draft,
        winType: 'tsumo',
        chankan: false,
        houtei: false,
      });
    }
  };

  const handleSelectRiichi = (riichi: RiichiState) => {
    onChangeDraft({
      ...draft,
      riichi,
      ippatsu: riichi === 'none' ? false : draft.ippatsu,
      tenhou: riichi !== 'none' ? false : draft.tenhou,
      chiihou: riichi !== 'none' ? false : draft.chiihou,
    });
    if (riichi === 'none' && hand.uraDoraIndicators.length > 0) {
      onChangeHand({ ...hand, uraDoraIndicators: [] });
    }
  };

  const handleAddDoraIndicator = (tile: TileCode) => {
    if ((totalPhysicalUsage.get(normalizeTile(tile)) ?? 0) >= 4) {
      return;
    }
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

  const windDone = draft.roundWind !== null && draft.seatWind !== null;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-bold text-stone-900 text-balance">
          あがり方・場況の入力
        </h2>
        <p className="mt-0.5 text-xs text-stone-500 text-pretty">
          必須項目をすべて選ぶと点数を計算できます。
        </p>
      </div>

      {/* 必須 4 項目を 1 つの整然としたフォーム面に集約 */}
      <section
        aria-label="必須の場況入力"
        className="divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white shadow-xs"
      >
        {/* 1. あなたは？ */}
        <div className="p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center">
              <h3 className="text-sm font-semibold text-stone-900">あなたは？</h3>
              <HelpTip
                title="親（東家）と子"
                description="東家（親）はあがったときの点数が子の 1.5 倍になります。親を選ぶと自分の風も自動で「東」になります。"
              />
            </div>
            <FieldStatus done={draft.isDealer !== null} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <SelectButton
              selected={draft.isDealer === true}
              onClick={() => handleSelectDealer(true)}
              title="親（東家）"
              subtitle="点数 1.5 倍"
            />
            <SelectButton
              selected={draft.isDealer === false}
              onClick={() => handleSelectDealer(false)}
              title="子"
              subtitle={rule.playerCount === 3 ? '南・西家' : '南・西・北家'}
            />
          </div>
        </div>

        {/* 2. あがり方は？ */}
        <div className="p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center">
              <h3 className="text-sm font-semibold text-stone-900">あがり方は？</h3>
              <HelpTip
                title="ツモとロン"
                description="ツモは自分で山から引いてあがること（全員から少しずつもらう）。ロンは相手が捨てた牌であがること（その人 1 人からもらう）です。"
              />
            </div>
            <FieldStatus done={draft.winType !== null} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <SelectButton
              selected={draft.winType === 'tsumo'}
              onClick={() => handleSelectWinType('tsumo')}
              title="ツモ"
              subtitle="自分で引いた"
            />
            <SelectButton
              selected={draft.winType === 'ron'}
              onClick={() => handleSelectWinType('ron')}
              title="ロン"
              subtitle="相手から出た"
            />
          </div>
        </div>

        {/* 3. リーチしましたか？ */}
        <div className="p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center">
              <h3 className="text-sm font-semibold text-stone-900">リーチしましたか？</h3>
              <HelpTip
                title="リーチ・一発"
                description="鳴いていない（門前）ときに 1,000 点棒を出して宣言する役です。宣言後 1 巡以内にあがると「一発」がつきます。"
              />
            </div>
            <FieldStatus done={draft.riichi !== null} />
          </div>
          {hasOpenMeld && (
            <p className="mb-2 text-xs text-stone-500">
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

          {isRiichiSelected && (
            <label className="mt-2.5 flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2">
              <div>
                <span className="text-xs font-semibold text-stone-900">
                  一発（イッパツ）
                </span>
                <span className="block text-[11px] text-stone-500">
                  リーチ後 1 巡以内に鳴きが入らずあがった（+1 翻）
                </span>
              </div>
              <input
                type="checkbox"
                checked={draft.ippatsu}
                onChange={(e) =>
                  onChangeDraft(
                    toggleSpecialContextFlag(draft, 'ippatsu', e.target.checked),
                  )
                }
                className="size-4 accent-emerald-800"
              />
            </label>
          )}
        </div>

        {/* 4. 今の場と自分の風 */}
        <div className="p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center">
              <h3 className="text-sm font-semibold text-stone-900">今の場と自分の風</h3>
              <HelpTip
                title="場風（バカゼ）と自風（ジカゼ）"
                description="東場（東1〜4局）なら場風は「東」、南場なら「南」です。自分の風（座っている方角）の牌を 3 枚集めると役になります。"
              />
            </div>
            <FieldStatus done={windDone} />
          </div>

          <div className="space-y-2.5">
            <div>
              <p className="mb-1.5 text-xs font-medium text-stone-500">
                場風（いま東場？南場？）
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {WINDS.map((w) => {
                  const selected = draft.roundWind === w.value;
                  return (
                    <button
                      key={`round-${w.value}`}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onChangeDraft({ ...draft, roundWind: w.value })}
                      className={cn(
                        'min-h-10 rounded-lg border text-sm font-semibold transition-colors duration-150',
                        selected
                          ? 'border-emerald-800 bg-emerald-800 text-white'
                          : 'border-stone-200 bg-stone-50 text-stone-800 hover:border-stone-300',
                      )}
                    >
                      {w.label}場
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-medium text-stone-500">
                自分の風（座り位置）
                {draft.isDealer === true && (
                  <span className="ml-1.5 text-emerald-800">
                    ※親のため自動で東
                  </span>
                )}
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {WINDS.map((w) => {
                  const allowed = availableSeatWinds.some((a) => a.value === w.value);
                  const selected = draft.seatWind === w.value;
                  return (
                    <button
                      key={`seat-${w.value}`}
                      type="button"
                      aria-pressed={selected}
                      disabled={!allowed}
                      onClick={() => onChangeDraft({ ...draft, seatWind: w.value })}
                      className={cn(
                        'min-h-10 rounded-lg border text-sm font-semibold transition-colors duration-150',
                        selected
                          ? 'border-emerald-800 bg-emerald-800 text-white'
                          : allowed
                            ? 'border-stone-200 bg-stone-50 text-stone-800 hover:border-stone-300'
                            : 'cursor-not-allowed border-stone-100 bg-stone-50 text-stone-300',
                      )}
                    >
                      {w.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ドラ表示牌ピッカー（丸投げ自動カウント） */}
      <section className="rounded-xl border border-stone-200 bg-white p-3.5 shadow-xs">
        <div className="mb-1 flex items-center">
          <h3 className="text-sm font-semibold text-stone-900">
            ドラ表示牌（めくられている牌）
          </h3>
          <HelpTip
            title="ドラ表示牌とは？"
            description="卓の王牌でめくられている牌をそのまま選んでください。「次の牌がドラ」という計算はアプリが自動で行います。"
          />
        </div>
        <p className="mb-3 text-xs leading-relaxed text-stone-500 text-pretty">
          卓上でめくられている表示牌をそのまま選ぶと、実際のドラと所持枚数を自動計算します
          {rule.playerCount === 3 && '（三麻：一萬表示 → 九萬がドラ）'}。
        </p>

        {/* 表ドラ表示牌リスト */}
        <div className="space-y-2">
          {hand.doraIndicators.map((indicator, idx) => {
            const actualDora = getDoraTileFromIndicator(indicator, rule.playerCount);
            const hitCount = baseCounts.get(actualDora) ?? 0;
            return (
              <DoraIndicatorRow
                key={`omote-${idx}-${indicator}`}
                label="表ドラ"
                indicator={indicator}
                actualDora={actualDora}
                hitCount={hitCount}
                onRemove={() => handleRemoveDoraIndicator('omote', idx)}
              />
            );
          })}

          {hand.doraIndicators.length < 5 && (
            <button
              type="button"
              onClick={() => setDoraPickerKind('omote')}
              className="min-h-10 w-full rounded-lg border border-dashed border-stone-300 bg-stone-50 text-xs font-semibold text-stone-800 tabular-nums transition-colors duration-150 hover:border-emerald-800 hover:bg-emerald-50/40"
            >
              ＋ 表ドラ表示牌を選ぶ（{hand.doraIndicators.length}/5）
            </button>
          )}
        </div>

        {/* 裏ドラ表示牌（リーチ時のみ展開） */}
        {isRiichiSelected && (
          <div className="mt-3.5 border-t border-stone-200 pt-3.5">
            <p className="mb-2 text-xs font-semibold text-stone-700">
              裏ドラ表示牌（リーチ時）
            </p>
            <div className="space-y-2">
              {hand.uraDoraIndicators.map((indicator, idx) => {
                const actualDora = getDoraTileFromIndicator(
                  indicator,
                  rule.playerCount,
                );
                const hitCount = baseCounts.get(actualDora) ?? 0;
                return (
                  <DoraIndicatorRow
                    key={`ura-${idx}-${indicator}`}
                    label="裏ドラ"
                    indicator={indicator}
                    actualDora={actualDora}
                    hitCount={hitCount}
                    onRemove={() => handleRemoveDoraIndicator('ura', idx)}
                  />
                );
              })}
              {hand.uraDoraIndicators.length < 5 && (
                <button
                  type="button"
                  onClick={() => setDoraPickerKind('ura')}
                  className="min-h-10 w-full rounded-lg border border-dashed border-stone-300 bg-stone-50 text-xs font-semibold text-stone-800 tabular-nums transition-colors duration-150 hover:border-emerald-800 hover:bg-emerald-50/40"
                >
                  ＋ 裏ドラ表示牌を選ぶ（{hand.uraDoraIndicators.length}/5）
                </button>
              )}
            </div>
          </div>
        )}

        {/* 三麻モード専用：抜きドラ（北）カウンター */}
        {rule.playerCount === 3 && (
          <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-stone-200 pt-3.5">
            <div>
              <div className="flex items-center">
                <span className="text-sm font-semibold text-stone-900">
                  抜きドラ（北）
                </span>
                <HelpTip
                  title="三人打ちの抜きドラ（北抜き）"
                  description="手牌の「北」を脇に抜いた枚数です。1 枚につきドラ +1 翻になりますが、役なしの代わりにはなりません。"
                />
              </div>
              <p className="text-xs text-stone-500">抜いた北の枚数（0〜4 枚）</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="抜きドラを1枚減らす"
                onClick={() => {
                  const nextKita = Math.max(0, hand.kitaCount - 1);
                  onChangeHand({
                    ...hand,
                    kitaCount: nextKita,
                  });
                  if (nextKita === 0 && !hasKanMeld && draft.rinshan) {
                    onChangeDraft({ ...draft, rinshan: false });
                  }
                }}
                disabled={hand.kitaCount <= 0}
                className="flex size-9 items-center justify-center rounded-lg border border-stone-300 bg-white text-base font-semibold text-stone-800 transition-colors duration-150 hover:bg-stone-50 disabled:opacity-40"
              >
                −
              </button>
              <span
                data-testid="kita-count"
                className="w-7 text-center text-sm font-semibold text-stone-900 tabular-nums"
              >
                {hand.kitaCount}
              </span>
              <button
                type="button"
                aria-label="抜きドラを1枚増やす"
                onClick={() => {
                  const nextKita = Math.min(4, hand.kitaCount + 1);
                  onChangeHand({
                    ...hand,
                    kitaCount: nextKita,
                  });
                  if (nextKita > 0 && (draft.tenhou || draft.chiihou)) {
                    onChangeDraft({ ...draft, tenhou: false, chiihou: false });
                  }
                }}
                disabled={hand.kitaCount >= 4 || totalNorthUsed >= 4}
                className="flex size-9 items-center justify-center rounded-lg border border-stone-300 bg-white text-base font-semibold text-stone-800 transition-colors duration-150 hover:bg-stone-50 disabled:opacity-40"
              >
                ＋
              </button>
            </div>
          </div>
        )}
      </section>

      {/* オプション（本場・リーチ棒・特殊状況）折りたたみ */}
      <section className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-xs">
        <button
          type="button"
          aria-expanded={optionsOpen}
          aria-controls={optionsPanelId}
          onClick={() => setOptionsOpen((prev) => !prev)}
          className="flex w-full items-center justify-between gap-2 px-3.5 py-3 text-left transition-colors duration-150 hover:bg-stone-50"
        >
          <div>
            <h3 className="text-sm font-semibold text-stone-900">
              本場・リーチ棒・特殊役
            </h3>
            <p className="text-xs text-stone-500 tabular-nums">
              {draft.honba > 0 || draft.riichiSticks > 0
                ? `${draft.honba}本場 / リーチ棒 ${draft.riichiSticks}本`
                : '必要なときだけ開く（初期値 0）'}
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
            className={cn(
              'shrink-0 text-stone-400 transition-transform duration-150',
              optionsOpen && 'rotate-180',
            )}
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>

        {optionsOpen && (
          <div
            id={optionsPanelId}
            className="space-y-3 border-t border-stone-200 px-3.5 py-3.5"
          >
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
              <p className="mb-2 text-xs font-medium text-stone-500">特殊な状況</p>
              <div className="grid grid-cols-2 gap-2">
                {draft.winType === 'tsumo' && (
                  <>
                    <CheckChip
                      label="嶺上開花（カン直後ツモ）"
                      checked={draft.rinshan}
                      disabled={!canSelectRinshan}
                      onChange={(v) =>
                        onChangeDraft(toggleSpecialContextFlag(draft, 'rinshan', v))
                      }
                    />
                    <CheckChip
                      label="海底摸月（最後の1牌ツモ）"
                      checked={draft.haitei}
                      onChange={(v) =>
                        onChangeDraft(toggleSpecialContextFlag(draft, 'haitei', v))
                      }
                    />
                    {draft.isDealer === true && (
                      <CheckChip
                        label="天和（親の配牌あがり）"
                        checked={draft.tenhou}
                        disabled={!canSelectBlessing}
                        onChange={(v) =>
                          onChangeDraft(toggleSpecialContextFlag(draft, 'tenhou', v))
                        }
                      />
                    )}
                    {draft.isDealer === false && (
                      <CheckChip
                        label="地和（子の第1ツモあがり）"
                        checked={draft.chiihou}
                        disabled={!canSelectBlessing}
                        onChange={(v) =>
                          onChangeDraft(toggleSpecialContextFlag(draft, 'chiihou', v))
                        }
                      />
                    )}
                  </>
                )}
                {draft.winType === 'ron' && (
                  <>
                    <CheckChip
                      label="槍槓（相手の加槓をロン）"
                      checked={draft.chankan}
                      onChange={(v) =>
                        onChangeDraft(toggleSpecialContextFlag(draft, 'chankan', v))
                      }
                    />
                    <CheckChip
                      label="河底撈魚（最後の捨て牌ロン）"
                      checked={draft.houtei}
                      onChange={(v) =>
                        onChangeDraft(toggleSpecialContextFlag(draft, 'houtei', v))
                      }
                    />
                  </>
                )}
                {draft.winType === null && (
                  <p className="col-span-2 text-xs text-stone-500">
                    先に「ツモ / ロン」を選ぶと該当する特殊状況が表示されます。
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 親指が届く固定ボトムアクションバー */}
      <div className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white">
        <div className="mx-auto max-w-md px-4 pt-2.5 pb-3">
          {!canCalculate && (
            <p
              id={missingHintId}
              role="status"
              className="mb-2 truncate text-center text-xs font-medium text-amber-900 tabular-nums"
            >
              未選択（あと{missingLabels.length}項目）：{missingLabels.join('・')}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onBack}
              className="min-h-12 rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-700 transition-colors duration-150 hover:bg-stone-50"
            >
              戻る
            </button>
            <button
              type="button"
              onClick={onCalculate}
              disabled={!canCalculate}
              aria-describedby={!canCalculate ? missingHintId : undefined}
              className="min-h-12 flex-1 rounded-lg bg-emerald-800 px-4 text-sm font-semibold text-white transition-colors duration-150 hover:bg-emerald-900 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500"
            >
              点数を計算する
            </button>
          </div>
        </div>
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
        baseTileUsage={totalPhysicalUsage}
        onSelect={handleAddDoraIndicator}
        onClose={() => setDoraPickerKind(null)}
      />
    </div>
  );
}

function FieldStatus({ done }: { readonly done: boolean }) {
  if (done) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800">
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M20 6 9 17l-5-5" />
        </svg>
        選択済
      </span>
    );
  }
  return <span className="text-[11px] font-medium text-stone-400">必須</span>;
}

interface DoraIndicatorRowProps {
  readonly label: string;
  readonly indicator: TileCode;
  readonly actualDora: TileCode;
  readonly hitCount: number;
  readonly onRemove: () => void;
}

function DoraIndicatorRow({
  label,
  indicator,
  actualDora,
  hitCount,
  onRemove,
}: DoraIndicatorRowProps) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2">
      <div className="flex items-center gap-2">
        <MahjongTile tile={indicator} size="xs" />
        <span className="text-xs font-semibold text-stone-400" aria-hidden="true">
          →
        </span>
        <MahjongTile tile={actualDora} size="xs" />
        <div className="ml-1 text-xs">
          <p className="font-semibold text-stone-900">
            {label}：{getTileName(actualDora)}
          </p>
          <p className="text-stone-600 tabular-nums">
            手牌に <strong className="font-semibold text-emerald-800">{hitCount} 枚</strong>
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`${label}の表示牌を削除`}
        className="inline-flex size-8 items-center justify-center rounded-lg text-stone-500 transition-colors duration-150 hover:bg-stone-200/70 hover:text-stone-900"
      >
        <svg
          width="14"
          height="14"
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
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'min-h-12 rounded-lg border px-3 py-2 text-center transition-colors duration-150',
        selected
          ? 'border-emerald-800 bg-emerald-800 text-white'
          : disabled
            ? 'cursor-not-allowed border-stone-100 bg-stone-50 text-stone-300'
            : 'border-stone-200 bg-stone-50 text-stone-900 hover:border-stone-300',
      )}
    >
      <span className="block text-sm font-semibold">{title}</span>
      {subtitle !== undefined && (
        <span
          className={cn(
            'mt-0.5 block text-[11px]',
            selected ? 'text-emerald-100' : 'text-stone-500',
          )}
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
    <div className="flex items-center justify-between gap-2 rounded-lg bg-stone-50 px-3 py-2">
      <div className="flex items-center text-xs font-medium text-stone-800">
        <span>{label}</span>
        <HelpTip title={helpTitle} description={helpDesc} />
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-label={`${label}を減らす`}
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={value <= 0}
          className="flex size-8 items-center justify-center rounded-lg border border-stone-300 bg-white text-sm font-semibold text-stone-800 transition-colors duration-150 hover:bg-stone-50 disabled:opacity-40"
        >
          −
        </button>
        <span className="min-w-12 text-center text-xs font-semibold text-stone-900 tabular-nums">
          {value} {unit}
        </span>
        <button
          type="button"
          aria-label={`${label}を増やす`}
          onClick={() => onChange(value + 1)}
          className="flex size-8 items-center justify-center rounded-lg border border-stone-300 bg-white text-sm font-semibold text-stone-800 transition-colors duration-150 hover:bg-stone-50"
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
  readonly disabled?: boolean;
  readonly onChange: (checked: boolean) => void;
}

function CheckChip({
  label,
  checked,
  disabled = false,
  onChange,
}: CheckChipProps) {
  return (
    <label
      className={cn(
        'flex min-h-10 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150',
        disabled
          ? 'cursor-not-allowed border-stone-100 bg-stone-50 text-stone-400 opacity-60'
          : checked
            ? 'cursor-pointer border-emerald-800 bg-emerald-50/70 text-emerald-950'
            : 'cursor-pointer border-stone-200 bg-stone-50 text-stone-700 hover:border-stone-300',
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 accent-emerald-800 disabled:cursor-not-allowed"
      />
      <span>{label}</span>
    </label>
  );
}
