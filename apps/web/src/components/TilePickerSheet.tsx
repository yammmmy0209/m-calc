import {
  getTileName,
  isSanmaForbiddenTile,
  isValidTileCode,
  normalizeTile,
  type BaseTileCode,
  type PlayerCount,
  type TileCode,
} from '@mahjong/mahjong-core';
import type { TileCandidate } from '@mahjong/vision-core';
import { useEffect, useId, useRef } from 'react';
import { attachModalAccessibility } from '../adapters/dialogAdapter.js';
import { cn } from '../utils/cn.js';
import { MahjongTile } from './MahjongTile.js';

export interface PreviewTileItem {
  readonly id: string;
  readonly tile: TileCode;
}

export type PreviewTileTarget =
  | { readonly kind: 'closed'; readonly index: number }
  | { readonly kind: 'win' };

export interface TilePickerSheetProps {
  readonly open: boolean;
  readonly title: string;
  readonly subtitle?: string;
  readonly playerCount: PlayerCount;
  /** 赤ドラ（0m/0p/0s）の選択肢を含めるかどうか */
  readonly includeRedTiles?: boolean;
  /** 低信頼度牌などの上位候補（ある場合は最上段に大きく表示） */
  readonly candidates?: readonly TileCandidate[];
  /** 選択中の牌（ハイライト用） */
  readonly selectedTile?: TileCode | null;
  /** 削除ボタンを表示する場合のハンドラ */
  readonly onDelete?: () => void;
  /** 「この牌をあがり牌にする」アクション */
  readonly onMakeWinTile?: () => void;
  /** 連続入力モード（タップしても閉じず、上部プレビューを見ながら複数枚追加できる） */
  readonly continuousMode?: boolean;
  /** 連続入力モード時の門前手牌プレビュー */
  readonly previewClosedTiles?: readonly PreviewTileItem[];
  /** 連続入力モード時のあがり牌プレビュー */
  readonly previewWinTile?: PreviewTileItem | null;
  /** 連続入力モード時の目標枚数（通常 14、鳴き 1 組ごとに -3） */
  readonly targetCount?: number;
  /** 同種 4 枚上限チェック用の基準牌使用数 */
  readonly baseTileUsage?: ReadonlyMap<BaseTileCode, number>;
  /** 選択済み枚数バッジ表示用の牌コード別使用数 */
  readonly exactTileUsage?: ReadonlyMap<TileCode, number>;
  /** プレビュー内の牌をタップして取り消すハンドラ */
  readonly onRemovePreviewTile?: (target: PreviewTileTarget) => void;
  /** 連続入力モード時の「1 枚戻す」ハンドラ */
  readonly onUndoLast?: () => void;
  readonly onSelect: (tile: TileCode) => void;
  readonly onClose: () => void;
}

const MAN_TILES: readonly TileCode[] = ['1m', '2m', '3m', '4m', '5m', '0m', '6m', '7m', '8m', '9m'];
const PIN_TILES: readonly TileCode[] = ['1p', '2p', '3p', '4p', '5p', '0p', '6p', '7p', '8p', '9p'];
const SOU_TILES: readonly TileCode[] = ['1s', '2s', '3s', '4s', '5s', '0s', '6s', '7s', '8s', '9s'];
const HONOR_TILES: readonly TileCode[] = ['1z', '2z', '3z', '4z', '5z', '6z', '7z'];

interface SuitSection {
  readonly label: string;
  readonly tiles: readonly TileCode[];
}

/**
 * 下部から開く片手操作しやすい麻雀牌ピッカー（単発修正・複数枚連続入力の両対応）
 */
export function TilePickerSheet({
  open,
  title,
  subtitle,
  playerCount,
  includeRedTiles = true,
  candidates,
  selectedTile,
  onDelete,
  onMakeWinTile,
  continuousMode = false,
  previewClosedTiles = [],
  previewWinTile = null,
  targetCount = 14,
  baseTileUsage,
  exactTileUsage,
  onRemovePreviewTile,
  onUndoLast,
  onSelect,
  onClose,
}: TilePickerSheetProps) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open || sheetRef.current === null) {
      return;
    }
    return attachModalAccessibility(sheetRef.current, onClose);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const filterTiles = (tiles: readonly TileCode[]) =>
    includeRedTiles
      ? tiles
      : tiles.filter((t) => t !== '0m' && t !== '0p' && t !== '0s');

  const sections: SuitSection[] = [
    { label: '萬子', tiles: filterTiles(MAN_TILES) },
    { label: '筒子', tiles: filterTiles(PIN_TILES) },
    { label: '索子', tiles: filterTiles(SOU_TILES) },
    { label: '字牌', tiles: HONOR_TILES },
  ];

  const validCandidates = (candidates ?? []).filter(
    (c): c is { label: TileCode; confidence: number } =>
      c.label !== 'back' &&
      isValidTileCode(c.label) &&
      !(playerCount === 3 && isSanmaForbiddenTile(c.label)),
  );

  const currentCount = previewClosedTiles.length + (previewWinTile !== null ? 1 : 0);
  const remainingCount = Math.max(0, targetCount - currentCount);
  const isTargetReached = continuousMode && currentCount >= targetCount;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={sheetRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl outline-none"
      >
        {/* 固定ヘッダー＋連続入力プレビュー */}
        <div className="shrink-0 border-b border-stone-200 px-4 pt-3 pb-3">
          <div className="mx-auto mb-2.5 h-1 w-9 rounded-full bg-stone-300" aria-hidden="true" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3
                  id={titleId}
                  className="text-base font-semibold text-stone-900 text-balance"
                >
                  {title}
                </h3>
                {continuousMode && (
                  <span
                    data-testid="continuous-count-badge"
                    className={cn(
                      'rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums',
                      isTargetReached
                        ? 'bg-emerald-100 text-emerald-900'
                        : 'bg-stone-100 text-stone-700',
                    )}
                  >
                    {currentCount} / {targetCount} 枚
                  </span>
                )}
              </div>
              {subtitle !== undefined && (
                <p className="mt-0.5 text-xs text-stone-500 text-pretty">
                  {subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={continuousMode ? '入力を完了して閉じる' : '牌ピッカーを閉じる'}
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

          {/* 連続入力モード時のリアルタイム横1列手牌プレビュー */}
          {continuousMode && (
            <div className="mt-2.5">
              <div
                data-testid="continuous-preview-row"
                className="flex min-h-14 flex-nowrap items-end gap-0.5 overflow-x-auto rounded-lg border border-stone-200 bg-stone-50 px-2 pt-2 pb-4"
              >
                {currentCount === 0 ? (
                  <p className="w-full py-2 text-center text-xs text-stone-500">
                    下の牌をタップして追加してください
                  </p>
                ) : (
                  <>
                    {previewClosedTiles.map((item, idx) => (
                      <div
                        key={item.id}
                        className="min-w-[18px] max-w-[30px] flex-1"
                      >
                        <MahjongTile
                          tile={item.tile}
                          fluid
                          ariaLabel={`${getTileName(item.tile)}を取り消す`}
                          onClick={
                            onRemovePreviewTile !== undefined
                              ? () =>
                                  onRemovePreviewTile({
                                    kind: 'closed',
                                    index: idx,
                                  })
                              : undefined
                          }
                        />
                      </div>
                    ))}
                    {previewWinTile !== null && (
                      <div className="relative ml-1.5 min-w-[18px] max-w-[30px] flex-1">
                        <MahjongTile
                          tile={previewWinTile.tile}
                          fluid
                          isWinTile
                          ariaLabel={`あがり牌 ${getTileName(previewWinTile.tile)}を取り消す`}
                          onClick={
                            onRemovePreviewTile !== undefined
                              ? () => onRemovePreviewTile({ kind: 'win' })
                              : undefined
                          }
                        />
                        <span className="pointer-events-none absolute -bottom-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-amber-600 px-1 text-[8px] leading-tight font-semibold text-white">
                          あがり
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>
              <p
                className={cn(
                  'mt-1.5 text-xs font-medium tabular-nums',
                  isTargetReached ? 'text-emerald-800' : 'text-stone-500',
                )}
              >
                {isTargetReached
                  ? `${targetCount} 枚そろいました。下の「完了」を押してください。`
                  : currentCount === 0
                    ? `あと ${remainingCount} 枚選べます`
                    : `あと ${remainingCount} 枚（上の牌をタップすると取り消せます）`}
              </p>
            </div>
          )}
        </div>

        {/* スクロール可能な牌パレット領域 */}
        <div className="flex-1 overflow-y-auto px-4 py-3.5">
          {/* 補助アクション（単発修正時：あがり牌切替 / 削除） */}
          {(onMakeWinTile !== undefined || onDelete !== undefined) && (
            <div className="mb-3.5 flex gap-2">
              {onMakeWinTile !== undefined && (
                <button
                  type="button"
                  onClick={onMakeWinTile}
                  className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-950 transition-colors duration-150 hover:bg-amber-100"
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
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                  この牌をあがり牌にする
                </button>
              )}
              {onDelete !== undefined && (
                <button
                  type="button"
                  onClick={onDelete}
                  className="inline-flex min-h-10 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3.5 text-xs font-semibold text-red-700 transition-colors duration-150 hover:bg-red-100"
                >
                  削除
                </button>
              )}
            </div>
          )}

          {/* 低信頼度牌の上位候補セクション */}
          {validCandidates.length > 0 && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50/60 p-3">
              <p className="mb-2 text-xs font-semibold text-red-900">
                上位候補（タップで即修正）
              </p>
              <div className="grid grid-cols-2 gap-2">
                {validCandidates.map((cand) => (
                  <button
                    key={`${cand.label}-${cand.confidence}`}
                    type="button"
                    onClick={() => onSelect(cand.label)}
                    className="flex min-h-14 items-center gap-2.5 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-left transition-colors duration-150 hover:border-red-400"
                  >
                    <MahjongTile tile={cand.label} size="xs" />
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold text-stone-900">
                        {getTileName(cand.label)}
                      </span>
                      <span className="block text-[11px] text-stone-500 tabular-nums">
                        一致度 {Math.round(cand.confidence * 100)}%
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {playerCount === 3 && (
            <p className="mb-3 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-600 text-pretty">
              三人打ちモードのため、萬子の 2〜8 は選択できません。
            </p>
          )}

          {/* 全牌一覧 */}
          <div className="space-y-3.5">
            {sections.map((section) => (
              <div key={section.label}>
                <p className="mb-1.5 text-xs font-medium text-stone-500">
                  {section.label}
                </p>
                <div className="grid grid-cols-5 gap-1.5">
                  {section.tiles.map((tile) => {
                    const forbidden =
                      playerCount === 3 && isSanmaForbiddenTile(tile);
                    const baseCount =
                      baseTileUsage?.get(normalizeTile(tile)) ?? 0;
                    const exactCount = exactTileUsage?.get(tile) ?? 0;
                    const reachedFourLimit = baseCount >= 4;
                    const isDisabled =
                      forbidden || reachedFourLimit || isTargetReached;

                    return (
                      <div
                        key={tile}
                        className="relative flex items-center justify-center rounded-lg bg-stone-50 py-1"
                      >
                        <MahjongTile
                          tile={tile}
                          size="sm"
                          disabled={isDisabled}
                          selected={selectedTile === tile}
                          onClick={() => onSelect(tile)}
                        />
                        {continuousMode && exactCount > 0 && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute top-0.5 right-0.5 rounded bg-emerald-800 px-1 py-0.5 text-[10px] leading-none font-semibold text-white tabular-nums"
                          >
                            {exactCount}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 親指が届く固定ボトムフッター（連続入力モード時） */}
        {continuousMode && (
          <div className="safe-bottom shrink-0 border-t border-stone-200 bg-white px-4 pt-2.5 pb-3">
            <div className="flex gap-2">
              {onUndoLast !== undefined && (
                <button
                  type="button"
                  onClick={onUndoLast}
                  disabled={currentCount === 0}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 text-sm font-medium text-stone-700 transition-colors duration-150 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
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
                  >
                    <path d="M9 14 4 9l5-5" />
                    <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" />
                  </svg>
                  1枚戻す
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className={cn(
                  'min-h-11 flex-1 rounded-lg px-4 text-sm font-semibold tabular-nums transition-colors duration-150',
                  isTargetReached
                    ? 'bg-emerald-800 text-white hover:bg-emerald-900'
                    : 'bg-stone-900 text-white hover:bg-stone-800',
                )}
              >
                {isTargetReached
                  ? `完了（${currentCount}/${targetCount}枚）`
                  : `ここまでの ${currentCount} 枚で閉じる`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
