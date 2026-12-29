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
  if (!open) {
    return null;
  }

  const filterTiles = (tiles: readonly TileCode[]) =>
    includeRedTiles
      ? tiles
      : tiles.filter((t) => t !== '0m' && t !== '0p' && t !== '0s');

  const sections: SuitSection[] = [
    { label: '萬子（マンズ）', tiles: filterTiles(MAN_TILES) },
    { label: '筒子（ピンズ）', tiles: filterTiles(PIN_TILES) },
    { label: '索子（ソーズ）', tiles: filterTiles(SOU_TILES) },
    { label: '字牌（風・三元）', tiles: HONOR_TILES },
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl">
        {/* 固定ヘッダー＋連続入力プレビュー */}
        <div className="shrink-0 border-b border-slate-100 px-4 pt-4 pb-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">{title}</h3>
                {continuousMode && (
                  <span
                    data-testid="continuous-count-badge"
                    className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                      isTargetReached
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {currentCount} / {targetCount} 枚
                  </span>
                )}
              </div>
              {subtitle !== undefined && (
                <p className="mt-0.5 text-xs text-slate-600">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-bold transition active:scale-95 ${
                continuousMode && isTargetReached
                  ? 'bg-emerald-700 text-white shadow'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {continuousMode ? '完了' : '閉じる'}
            </button>
          </div>

          {/* 連続入力モード時のリアルタイム横1列手牌プレビュー */}
          {continuousMode && (
            <div className="mt-2.5 space-y-2">
              <div
                data-testid="continuous-preview-row"
                className="flex min-h-14 flex-nowrap items-end gap-0.5 overflow-x-auto rounded-2xl border border-slate-200 bg-slate-50 px-2 pt-2 pb-4"
              >
                {currentCount === 0 ? (
                  <p className="w-full py-2 text-center text-xs font-medium text-slate-500">
                    下の牌をタップして連続で追加できます
                  </p>
                ) : (
                  <>
                    {previewClosedTiles.map((item, idx) => (
                      <div
                        key={item.id}
                        className="flex-1 min-w-[18px] max-w-[30px]"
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
                      <div className="relative ml-1.5 flex-1 min-w-[18px] max-w-[30px]">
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
                        <span className="pointer-events-none absolute -bottom-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-amber-500 px-1 text-[8px] leading-tight font-extrabold text-white">
                          あがり
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                <p
                  className={`text-xs font-bold ${
                    isTargetReached ? 'text-emerald-700' : 'text-slate-600'
                  }`}
                >
                  {isTargetReached
                    ? `${targetCount} 枚そろいました！「完了」を押してください`
                    : currentCount === 0
                      ? `あと ${remainingCount} 枚入力してください`
                      : `あと ${remainingCount} 枚（上の牌をタップで削除）`}
                </p>
                {onUndoLast !== undefined && (
                  <button
                    type="button"
                    onClick={onUndoLast}
                    disabled={currentCount === 0}
                    className="min-h-8 shrink-0 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-700 active:scale-95 disabled:opacity-40"
                  >
                    ⌫ 1枚戻す
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* スクロール可能な牌パレット領域 */}
        <div className="flex-1 overflow-y-auto px-4 pt-3 pb-6">
          {/* 補助アクション（あがり牌切替 / 削除） */}
          {(onMakeWinTile !== undefined || onDelete !== undefined) && (
            <div className="mb-3 flex flex-wrap gap-2">
              {onMakeWinTile !== undefined && (
                <button
                  type="button"
                  onClick={onMakeWinTile}
                  className="flex-1 min-h-11 rounded-xl border border-amber-300 bg-amber-50 px-3 text-sm font-bold text-amber-900 active:scale-[0.98]"
                >
                  ★ この牌をあがり牌にする
                </button>
              )}
              {onDelete !== undefined && (
                <button
                  type="button"
                  onClick={onDelete}
                  className="min-h-11 rounded-xl border border-red-200 bg-red-50 px-4 text-sm font-bold text-red-700 active:scale-[0.98]"
                >
                  × 削除
                </button>
              )}
            </div>
          )}

          {/* 低信頼度牌の上位候補セクション */}
          {validCandidates.length > 0 && (
            <div className="mb-4 rounded-2xl border border-red-200 bg-red-50/70 p-3">
              <p className="mb-2 text-xs font-bold text-red-800">
                AI の上位候補（タップで 1 秒修正）
              </p>
              <div className="flex flex-wrap gap-3">
                {validCandidates.map((cand) => (
                  <button
                    key={`${cand.label}-${cand.confidence}`}
                    type="button"
                    onClick={() => onSelect(cand.label)}
                    className="flex min-h-16 items-center gap-2 rounded-xl border border-red-200 bg-white px-3 py-2 shadow-sm active:scale-95"
                  >
                    <MahjongTile tile={cand.label} size="sm" />
                    <span className="text-left">
                      <span className="block text-sm font-bold text-slate-900">
                        {getTileName(cand.label)}
                      </span>
                      <span className="block text-[11px] font-medium text-slate-500">
                        確信度 {Math.round(cand.confidence * 100)}%
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {playerCount === 3 && (
            <p className="mb-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
              三人打ちモード中：使わない 萬子の 2〜8 は選べないようにしています。
            </p>
          )}

          {/* 全牌一覧 */}
          <div className="space-y-3">
            {sections.map((section) => (
              <div key={section.label}>
                <p className="mb-1.5 text-xs font-bold text-slate-500">
                  {section.label}
                </p>
                <div className="grid grid-cols-5 gap-1.5">
                  {section.tiles.map((tile) => {
                    const forbidden =
                      playerCount === 3 && isSanmaForbiddenTile(tile);
                    const baseCount =
                      baseTileUsage?.get(normalizeTile(tile)) ?? 0;
                    const exactCount = exactTileUsage?.get(tile) ?? 0;
                    const reachedFourLimit = continuousMode && baseCount >= 4;
                    const isDisabled =
                      forbidden || reachedFourLimit || isTargetReached;

                    return (
                      <div
                        key={tile}
                        className="relative flex items-center justify-center rounded-xl bg-slate-50 py-1"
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
                            className="pointer-events-none absolute top-0.5 right-0.5 rounded-full bg-emerald-700 px-1.5 py-0.5 text-[10px] leading-none font-extrabold text-white shadow-sm"
                          >
                            ×{exactCount}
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
      </div>
    </div>
  );
}
