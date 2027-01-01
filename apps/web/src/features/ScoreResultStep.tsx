import {
  getTileName,
  type RoundContext,
  type RuleConfig,
  type ScoreCalculationOutcome,
} from '@mahjong/mahjong-core';
import { useId, useState } from 'react';
import { HelpTip } from '../components/HelpTip.js';
import { MahjongTile } from '../components/MahjongTile.js';
import {
  sortHandForResultDisplay,
  type EditableHandState,
} from '../types/handEditor.js';
import { cn } from '../utils/cn.js';

export interface ScoreResultStepProps {
  readonly outcome: ScoreCalculationOutcome;
  readonly hand: EditableHandState;
  readonly context: RoundContext;
  readonly rule: RuleConfig;
  readonly onEditHand: () => void;
  readonly onEditContext: () => void;
  readonly onNewScan: () => void;
}

function formatNumber(n: number): string {
  return n.toLocaleString('ja-JP');
}

/**
 * Step 4: 「誰がいくら払うか」最優先メインカード ＋ 成立役＆噛み砕いた符内訳シート
 */
export function ScoreResultStep({
  outcome,
  hand,
  context,
  rule,
  onEditHand,
  onEditContext,
  onNewScan,
}: ScoreResultStepProps) {
  const [detailSheetOpen, setDetailSheetOpen] = useState(true);
  const detailPanelId = useId();

  if (!outcome.ok) {
    return (
      <div className="space-y-4">
        <h2 className="text-base font-bold text-stone-900 text-balance">
          点数を計算できませんでした
        </h2>

        <section
          role="alert"
          className="rounded-xl border border-red-200 border-l-4 border-l-red-600 bg-white p-4"
        >
          <p className="text-sm font-semibold text-red-900 text-balance">
            {outcome.error.code === 'NO_YAKU'
              ? '役（ヤク）が 1 つも成立していません'
              : outcome.error.code === 'NOT_WINNING_HAND'
                ? 'あがりの形（4 面子 1 雀頭など）になっていません'
                : '入力内容に確認が必要です'}
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-stone-700 text-pretty">
            {outcome.error.message}
          </p>
          {outcome.error.code === 'NO_YAKU' && (
            <p className="mt-2.5 border-t border-stone-100 pt-2.5 text-xs leading-relaxed text-stone-600 text-pretty">
              ヒント：ドラだけではあがれません。「リーチ」や「ツモ」を選び忘れていないか、または牌の認識違いがないか確認してみてください。
            </p>
          )}
        </section>

        {/* 固定ボトムアクションバー */}
        <div className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white">
          <div className="mx-auto grid max-w-md grid-cols-2 gap-2 px-4 pt-2.5 pb-3">
            <button
              type="button"
              onClick={onEditHand}
              className="min-h-12 rounded-lg border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-800 transition-colors duration-150 hover:bg-stone-50"
            >
              手牌を修正
            </button>
            <button
              type="button"
              onClick={onEditContext}
              className="min-h-12 rounded-lg bg-emerald-800 px-3 text-sm font-semibold text-white transition-colors duration-150 hover:bg-emerald-900"
            >
              あがり方を見直す
            </button>
          </div>
        </div>
      </div>
    );
  }

  const { result } = outcome;
  const { payment, dora } = result;
  const displayHand = sortHandForResultDisplay(hand);

  const fuFormulaSummary = result.isYakuman
    ? '役満のため符計算は不要です'
    : result.fuDetails
        .filter((f) => f.category !== 'rounding')
        .map((f) => `${f.label} ${f.fu}符`)
        .join(' ＋ ');

  const rankHeadline =
    result.rank !== 'normal' && result.rankLabel !== ''
      ? result.rankLabel
      : `${result.han}翻 ${result.fu}符`;

  return (
    <div className="space-y-4">
      {/* 最優先メインカード：卓上でそのまま読み上げ・確認できる点数表スタイル */}
      <section className="overflow-hidden rounded-xl border border-emerald-900 bg-emerald-950 text-white shadow-sm">
        <div className="px-4 pt-4 pb-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-200">
            <span className="font-semibold">
              {context.isDealer ? '親' : '子'}・
              {context.winType === 'tsumo' ? 'ツモ' : 'ロン'}
            </span>
            <span className="font-semibold tabular-nums">
              {rankHeadline}
              {result.rank !== 'normal' &&
                (result.isYakuman
                  ? result.yakumanMultiplier > 1
                    ? `（×${result.yakumanMultiplier}）`
                    : ''
                  : `（${result.han}翻 ${result.fu}符）`)}
            </span>
          </div>

          <p
            data-testid="declaration-text"
            className="mt-2 text-3xl leading-tight font-bold tabular-nums text-white text-balance"
          >
            {payment.declarationText}
          </p>
        </div>

        {/* 誰がいくら払うかの明確な内訳 */}
        <div className="divide-y divide-white/10 border-t border-white/15 bg-black/20 px-4 text-sm">
          {context.winType === 'ron' && payment.ronPay !== undefined ? (
            <div className="flex items-center justify-between gap-2 py-2.5">
              <span className="text-xs font-medium text-emerald-100">
                放銃した相手から
              </span>
              <span className="shrink-0 whitespace-nowrap text-lg font-bold text-white tabular-nums">
                {formatNumber(payment.ronPay)} 点
              </span>
            </div>
          ) : context.isDealer && payment.nonDealerPay !== undefined ? (
            <div className="flex items-center justify-between gap-2 py-2.5">
              <span className="text-xs font-medium text-emerald-100 tabular-nums">
                子 {payment.nonDealerPayerCount ?? rule.playerCount - 1} 人から各自
              </span>
              <span className="shrink-0 whitespace-nowrap text-lg font-bold text-white tabular-nums">
                {formatNumber(payment.nonDealerPay)} 点
              </span>
            </div>
          ) : (
            <>
              {payment.nonDealerPay !== undefined && (
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <span className="text-xs font-medium text-emerald-100 tabular-nums">
                    子 {payment.nonDealerPayerCount ?? rule.playerCount - 2} 人から各自
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-base font-bold text-white tabular-nums">
                    {formatNumber(payment.nonDealerPay)} 点
                  </span>
                </div>
              )}
              {payment.dealerPay !== undefined && (
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <span className="text-xs font-medium text-emerald-100">
                    親（東家）から
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-base font-bold text-white tabular-nums">
                    {formatNumber(payment.dealerPay)} 点
                  </span>
                </div>
              )}
            </>
          )}

          <div className="flex items-center justify-between gap-2 py-2.5">
            <span className="text-xs text-emerald-200">
              合計獲得点
              {(payment.honbaBonus > 0 || payment.riichiBonus > 0) &&
                '（本場・供託込み）'}
            </span>
            <span className="shrink-0 whitespace-nowrap text-base font-semibold text-emerald-100 tabular-nums">
              ＋{formatNumber(payment.totalPoints)} 点
            </span>
          </div>
        </div>
      </section>

      {/* 手牌サマリー（理牌表示＋修正リンク） */}
      <section className="rounded-xl border border-stone-200 bg-white p-3.5 shadow-xs">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-stone-500">計算した手牌</p>
          <button
            type="button"
            onClick={onEditHand}
            className="text-xs font-semibold text-emerald-800 hover:text-emerald-950"
          >
            手牌を修正
          </button>
        </div>
        <div className="flex flex-nowrap items-end gap-0.5 overflow-x-auto rounded-lg bg-stone-50 px-2 py-2">
          {displayHand.closedTiles.map((t) => (
            <div key={t.id} className="min-w-[18px] max-w-[30px] flex-1">
              <MahjongTile tile={t.tile} fluid />
            </div>
          ))}
          {displayHand.winTile !== null && (
            <div className="ml-1.5 min-w-[18px] max-w-[30px] flex-1">
              <MahjongTile tile={displayHand.winTile.tile} fluid isWinTile />
            </div>
          )}
          {displayHand.melds.map((m) => (
            <span
              key={m.id}
              className="ml-1.5 inline-flex shrink-0 items-end gap-0.5 rounded bg-stone-200/70 px-1 py-0.5"
            >
              {m.tiles.map((t, idx) => (
                <MahjongTile
                  key={t.id}
                  tile={
                    m.type === 'ankan' && (idx === 0 || idx === 3)
                      ? 'back'
                      : t.tile
                  }
                  size="xs"
                  rotated={t.isRotated}
                />
              ))}
            </span>
          ))}
        </div>
      </section>

      {/* 「なぜこの点数？」詳細内訳セクション */}
      <section className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-xs">
        <button
          type="button"
          onClick={() => setDetailSheetOpen((prev) => !prev)}
          aria-expanded={detailSheetOpen}
          aria-controls={detailPanelId}
          className="flex w-full items-center justify-between gap-2 px-4 py-3.5 text-left transition-colors duration-150 hover:bg-stone-50"
        >
          <div>
            <h3 className="text-sm font-semibold text-stone-900">
              なぜこの点数？（役と符の内訳）
            </h3>
            <p className="mt-0.5 text-xs text-stone-500 tabular-nums">
              成立役 {result.yaku.length}件・ドラ {dora.totalDora}翻・{result.fu}符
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
              detailSheetOpen && 'rotate-180',
            )}
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>

        {detailSheetOpen && (
          <div
            id={detailPanelId}
            className="divide-y divide-stone-200 border-t border-stone-200"
          >
            {/* 成立した役一覧 */}
            <div className="px-4 py-3.5">
              <h4 className="mb-2 text-xs font-semibold text-stone-500">
                成立した役（ヤク）
              </h4>
              <ul className="divide-y divide-stone-100">
                {result.yaku.map((y) => (
                  <li key={y.id} className="py-2 first:pt-0 last:pb-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-sm font-semibold text-stone-900">
                          {y.name}
                        </span>
                        <span className="ml-1.5 text-[11px] text-stone-500">
                          {y.reading}
                        </span>
                      </div>
                      <span className="shrink-0 text-xs font-semibold text-emerald-800 tabular-nums">
                        {y.isYakuman
                          ? y.yakumanMultiplier && y.yakumanMultiplier > 1
                            ? `${y.yakumanMultiplier}倍役満`
                            : '役満'
                          : `${y.han}翻`}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-stone-600 text-pretty">
                      {y.description}
                    </p>
                  </li>
                ))}
              </ul>
            </div>

            {/* ドラの内訳 */}
            {dora.totalDora > 0 && (
              <div className="px-4 py-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-stone-500">
                    ドラの内訳
                  </h4>
                  <span className="text-xs font-semibold text-emerald-800 tabular-nums">
                    合計 ＋{dora.totalDora}翻
                  </span>
                </div>
                <ul className="space-y-1.5 text-xs text-stone-700">
                  {dora.omote.map((item, idx) => (
                    <li
                      key={`d-omote-${idx}`}
                      className="flex items-center justify-between gap-2"
                    >
                      <span>
                        表ドラ（表示 {getTileName(item.indicator)} →{' '}
                        <strong className="font-semibold text-stone-900">
                          {getTileName(item.doraTile)}
                        </strong>
                        ）
                      </span>
                      <span className="shrink-0 font-semibold text-stone-900 tabular-nums">
                        ＋{item.count}翻
                      </span>
                    </li>
                  ))}
                  {dora.ura.map((item, idx) => (
                    <li
                      key={`d-ura-${idx}`}
                      className="flex items-center justify-between gap-2"
                    >
                      <span>
                        裏ドラ（表示 {getTileName(item.indicator)} →{' '}
                        <strong className="font-semibold text-stone-900">
                          {getTileName(item.doraTile)}
                        </strong>
                        ）
                      </span>
                      <span className="shrink-0 font-semibold text-stone-900 tabular-nums">
                        ＋{item.count}翻
                      </span>
                    </li>
                  ))}
                  {dora.redCount > 0 && (
                    <li className="flex items-center justify-between gap-2">
                      <span>赤ドラ</span>
                      <span className="shrink-0 font-semibold text-stone-900 tabular-nums">
                        ＋{dora.redCount}翻
                      </span>
                    </li>
                  )}
                  {dora.kitaCount > 0 && (
                    <li className="flex items-center justify-between gap-2">
                      <span>抜きドラ（北）</span>
                      <span className="shrink-0 font-semibold text-stone-900 tabular-nums">
                        ＋{dora.kitaCount}翻
                      </span>
                    </li>
                  )}
                </ul>
              </div>
            )}

            {/* 噛み砕いた符の計算内訳 */}
            <div className="px-4 py-3.5">
              <div className="mb-2 flex items-center">
                <h4 className="text-xs font-semibold text-stone-500">
                  符（フ）の計算内訳
                </h4>
                <HelpTip
                  title="符（フ）とは？"
                  description="あがり方・待ちの形・同じ牌の組（刻子・槓子）などで決まる細かな点数ポイントです。合計の 1 の位を切り上げて 10 符単位にします。"
                />
              </div>

              <p className="mb-2.5 rounded-lg bg-stone-50 px-3 py-2 text-xs font-semibold leading-relaxed text-stone-800 tabular-nums text-pretty">
                {result.isYakuman
                  ? fuFormulaSummary
                  : `${fuFormulaSummary} → 最終 ${result.fu}符`}
              </p>

              <ul className="divide-y divide-stone-100 text-xs">
                {result.fuDetails.map((detail, idx) => (
                  <li
                    key={`${detail.category}-${idx}`}
                    className="flex items-start justify-between gap-2 py-2 first:pt-0 last:pb-0"
                  >
                    <div>
                      <span className="font-medium text-stone-900">
                        {detail.label}
                      </span>
                      <p className="text-[11px] text-stone-500 text-pretty">
                        {detail.description}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold text-stone-900 tabular-nums">
                      {detail.category === 'rounding' || detail.category === 'fixed'
                        ? `${detail.fu}符`
                        : detail.fu > 0
                          ? `＋${detail.fu}符`
                          : '0符'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>

      {/* 親指が届く固定ボトムアクションバー */}
      <div className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white">
        <div className="mx-auto grid max-w-md grid-cols-2 gap-2 px-4 pt-2.5 pb-3">
          <button
            type="button"
            onClick={onEditContext}
            className="min-h-12 rounded-lg border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-800 transition-colors duration-150 hover:bg-stone-50"
          >
            条件を変えて再計算
          </button>
          <button
            type="button"
            onClick={onNewScan}
            className="min-h-12 rounded-lg bg-emerald-800 px-3 text-sm font-semibold text-white transition-colors duration-150 hover:bg-emerald-900"
          >
            次の手牌を撮る
          </button>
        </div>
      </div>
    </div>
  );
}
