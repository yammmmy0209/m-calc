import {
  getTileName,
  type RoundContext,
  type RuleConfig,
  type ScoreCalculationOutcome,
} from '@mahjong/mahjong-core';
import { useState } from 'react';
import { HelpTip } from '../components/HelpTip.js';
import { MahjongTile } from '../components/MahjongTile.js';
import {
  sortHandForResultDisplay,
  type EditableHandState,
} from '../types/handEditor.js';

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

  if (!outcome.ok) {
    return (
      <div className="space-y-4">
        <div>
          <span className="text-xs font-bold text-red-700">STEP 4 / 4</span>
          <h2 className="text-lg font-extrabold text-slate-900">
            点数を計算できませんでした
          </h2>
        </div>

        <section
          role="alert"
          className="rounded-3xl border border-red-200 bg-red-50 p-5 shadow-sm"
        >
          <p className="text-base font-extrabold text-red-900">
            {outcome.error.code === 'NO_YAKU'
              ? '役（ヤク）が 1 つも成立していません'
              : outcome.error.code === 'NOT_WINNING_HAND'
                ? 'あがりの形（4 面子 1 雀頭など）になっていません'
                : '入力内容に確認が必要です'}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-red-800">
            {outcome.error.message}
          </p>
          {outcome.error.code === 'NO_YAKU' && (
            <p className="mt-2 rounded-xl bg-white/80 p-3 text-xs leading-relaxed text-slate-700">
              ヒント：ドラだけではあがれません。「リーチ」や「ツモ」を選び忘れていないか、または牌の認識違いがないか確認してみてください。
            </p>
          )}
        </section>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onEditHand}
            className="min-h-12 rounded-2xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-800"
          >
            手牌を修正する
          </button>
          <button
            type="button"
            onClick={onEditContext}
            className="min-h-12 rounded-2xl bg-emerald-700 px-3 text-sm font-bold text-white shadow"
          >
            あがり方を見直す
          </button>
        </div>
      </div>
    );
  }

  const { result } = outcome;
  const { payment, dora } = result;
  const displayHand = sortHandForResultDisplay(hand);

  // 噛み砕いた符の計算式テキスト
  const fuFormulaSummary = result.isYakuman
    ? '役満のため符計算は不要です'
    : result.fuDetails
        .filter((f) => f.category !== 'rounding')
        .map((f) => `${f.label} ${f.fu}符`)
        .join(' ＋ ');

  return (
    <div className="space-y-4">
      <div>
        <span className="text-xs font-bold text-emerald-700">STEP 4 / 4</span>
        <h2 className="text-lg font-extrabold text-slate-900">
          計算結果・申告ガイド
        </h2>
      </div>

      {/* 最優先メインカード：誰がいくら払うか */}
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-900 p-5 text-white shadow-xl">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-amber-400 px-3 py-1 text-xs font-extrabold text-slate-950">
            {result.rank !== 'normal' && result.rankLabel !== ''
              ? result.rankLabel
              : `${result.han}翻 ${result.fu}符`}
          </span>
          <span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-bold text-emerald-100">
            {context.isDealer ? '親' : '子'}・{context.winType === 'tsumo' ? 'ツモ' : 'ロン'}
          </span>
          {result.rank !== 'normal' && (
            <span className="rounded-full bg-white/15 px-2.5 py-1 text-xs font-bold text-emerald-100">
              {result.isYakuman
                ? `役満${result.yakumanMultiplier > 1 ? ` ×${result.yakumanMultiplier}` : ''}`
                : `${result.han}翻 ${result.fu}符`}
            </span>
          )}
        </div>

        <p
          data-testid="declaration-text"
          className="mt-1 text-3xl leading-snug font-black tracking-tight text-white"
        >
          {payment.declarationText}
        </p>

        {/* 誰がいくら払うかの明確な内訳カード */}
        <div className="mt-4 grid grid-cols-1 gap-2 rounded-2xl bg-black/25 p-3.5">
          {context.winType === 'ron' && payment.ronPay !== undefined ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-emerald-100">
                放銃した相手から
              </span>
              <span className="shrink-0 whitespace-nowrap text-xl font-black text-amber-300">
                {formatNumber(payment.ronPay)} 点
              </span>
            </div>
          ) : context.isDealer && payment.nonDealerPay !== undefined ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-emerald-100">
                子 {payment.nonDealerPayerCount ?? (rule.playerCount - 1)} 人から各自
              </span>
              <span className="shrink-0 whitespace-nowrap text-xl font-black text-amber-300">
                {formatNumber(payment.nonDealerPay)} 点
              </span>
            </div>
          ) : (
            <>
              {payment.nonDealerPay !== undefined && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-emerald-100">
                    子 {payment.nonDealerPayerCount ?? (rule.playerCount - 2)} 人から各自
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-lg font-black text-amber-300">
                    {formatNumber(payment.nonDealerPay)} 点
                  </span>
                </div>
              )}
              {payment.dealerPay !== undefined && (
                <div className="flex items-center justify-between gap-2 border-t border-white/15 pt-2">
                  <span className="text-sm font-bold text-emerald-100">
                    親（東家）から
                  </span>
                  <span className="shrink-0 whitespace-nowrap text-lg font-black text-amber-300">
                    {formatNumber(payment.dealerPay)} 点
                  </span>
                </div>
              )}
            </>
          )}

          <div className="mt-1 flex items-center justify-between gap-2 border-t border-white/20 pt-2.5">
            <span className="text-xs font-semibold text-emerald-200">
              あなたの合計獲得点
              {(payment.honbaBonus > 0 || payment.riichiBonus > 0) &&
                `（本場・供託込み）`}
            </span>
            <span className="shrink-0 whitespace-nowrap text-lg font-extrabold text-white">
              ＋{formatNumber(payment.totalPoints)} 点
            </span>
          </div>
        </div>
      </section>

      {/* 手牌サマリー（あがり役が分かりやすいよう門前・チーを理牌して表示） */}
      <section className="rounded-3xl border border-slate-200 bg-white px-3 py-3.5 shadow-sm">
        <p className="mb-2 text-xs font-bold text-slate-500">計算した手牌</p>
        <div className="flex flex-nowrap items-end gap-0.5 overflow-x-auto px-1.5 pt-1 pb-1">
          {displayHand.closedTiles.map((t) => (
            <div key={t.id} className="flex-1 min-w-[18px] max-w-[30px]">
              <MahjongTile tile={t.tile} fluid />
            </div>
          ))}
          {displayHand.winTile !== null && (
            <div className="ml-1.5 flex-1 min-w-[18px] max-w-[30px]">
              <MahjongTile tile={displayHand.winTile.tile} fluid isWinTile />
            </div>
          )}
          {displayHand.melds.map((m) => (
            <span
              key={m.id}
              className="ml-1.5 inline-flex shrink-0 items-end gap-0.5 rounded-lg bg-slate-100 px-1 py-0.5"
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

      {/* 「なぜこの点数？」詳細内訳シート */}
      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
        <button
          type="button"
          onClick={() => setDetailSheetOpen((prev) => !prev)}
          aria-expanded={detailSheetOpen}
          className="flex w-full items-center justify-between gap-2 text-left"
        >
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              なぜこの点数？（役と符の詳しい内訳）
            </h3>
            <p className="text-xs text-slate-500">
              成立役 {result.yaku.length} 件・ドラ {dora.totalDora} 翻・{result.fu} 符
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800">
            {detailSheetOpen ? '閉じる' : '内訳を見る'}
          </span>
        </button>

        {detailSheetOpen && (
          <div className="mt-4 space-y-4 border-t border-slate-100 pt-4">
            {/* 成立した役一覧 */}
            <div>
              <h4 className="mb-2 text-xs font-bold text-slate-500">
                成立した役（ヤク）
              </h4>
              <ul className="space-y-2">
                {result.yaku.map((y) => (
                  <li
                    key={y.id}
                    className="rounded-2xl border border-slate-100 bg-slate-50 px-3.5 py-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="text-sm font-extrabold text-slate-900">
                          {y.name}
                        </span>
                        <span className="ml-1.5 text-[11px] text-slate-500">
                          （{y.reading}）
                        </span>
                      </div>
                      <span className="shrink-0 rounded-lg bg-emerald-700 px-2 py-0.5 text-xs font-bold text-white">
                        {y.isYakuman
                          ? y.yakumanMultiplier && y.yakumanMultiplier > 1
                            ? `${y.yakumanMultiplier}倍役満`
                            : '役満'
                          : `${y.han}翻`}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {y.description}
                    </p>
                  </li>
                ))}
              </ul>
            </div>

            {/* ドラの内訳 */}
            {dora.totalDora > 0 && (
              <div>
                <h4 className="mb-2 text-xs font-bold text-slate-500">
                  ドラの内訳（合計 ＋{dora.totalDora} 翻）
                </h4>
                <div className="space-y-1.5 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950">
                  {dora.omote.map((item, idx) => (
                    <div
                      key={`d-omote-${idx}`}
                      className="flex items-center justify-between"
                    >
                      <span>
                        表ドラ（表示 {getTileName(item.indicator)} → 実ドラ{' '}
                        <strong>{getTileName(item.doraTile)}</strong>）
                      </span>
                      <span className="font-extrabold">＋{item.count} 翻</span>
                    </div>
                  ))}
                  {dora.ura.map((item, idx) => (
                    <div
                      key={`d-ura-${idx}`}
                      className="flex items-center justify-between"
                    >
                      <span>
                        裏ドラ（表示 {getTileName(item.indicator)} → 実ドラ{' '}
                        <strong>{getTileName(item.doraTile)}</strong>）
                      </span>
                      <span className="font-extrabold">＋{item.count} 翻</span>
                    </div>
                  ))}
                  {dora.redCount > 0 && (
                    <div className="flex items-center justify-between">
                      <span>赤ドラ</span>
                      <span className="font-extrabold">＋{dora.redCount} 翻</span>
                    </div>
                  )}
                  {dora.kitaCount > 0 && (
                    <div className="flex items-center justify-between">
                      <span>抜きドラ（北）</span>
                      <span className="font-extrabold">＋{dora.kitaCount} 翻</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 噛み砕いた符の計算内訳 */}
            <div>
              <div className="mb-2 flex items-center">
                <h4 className="text-xs font-bold text-slate-500">
                  符（フ）の計算内訳
                </h4>
                <HelpTip
                  title="符（フ）とは？"
                  description="あがり方・待ちの形・同じ牌の組（刻子・槓子）などで決まる細かな点数ポイントです。合計の 1 の位を切り上げて 10 符単位にします。"
                />
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <p className="mb-2.5 rounded-xl bg-white px-3 py-2 text-xs font-bold leading-relaxed text-emerald-950">
                  {result.isYakuman
                    ? fuFormulaSummary
                    : `${fuFormulaSummary} → 最終 ${result.fu} 符`}
                </p>

                <ul className="space-y-1.5 text-xs">
                  {result.fuDetails.map((detail, idx) => (
                    <li
                      key={`${detail.category}-${idx}`}
                      className="flex items-start justify-between gap-2 border-b border-slate-200/70 pb-1.5 last:border-b-0 last:pb-0"
                    >
                      <div>
                        <span className="font-bold text-slate-800">
                          {detail.label}
                        </span>
                        <p className="text-[11px] text-slate-500">
                          {detail.description}
                        </p>
                      </div>
                      <span className="shrink-0 font-extrabold text-slate-900">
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
          </div>
        )}
      </section>

      {/* 下部ナビゲーション */}
      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <button
          type="button"
          onClick={onEditContext}
          className="min-h-12 rounded-2xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-800"
        >
          条件を変えて再計算
        </button>
        <button
          type="button"
          onClick={onNewScan}
          className="min-h-12 rounded-2xl bg-emerald-700 px-3 text-sm font-bold text-white shadow"
        >
          次の手牌を撮る
        </button>
      </div>
    </div>
  );
}
