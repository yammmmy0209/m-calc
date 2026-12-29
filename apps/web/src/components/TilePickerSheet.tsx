import {
  getTileName,
  isSanmaForbiddenTile,
  isValidTileCode,
  type PlayerCount,
  type TileCode,
} from '@mahjong/mahjong-core';
import type { TileCandidate } from '@mahjong/vision-core';
import { MahjongTile } from './MahjongTile.js';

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
 * 下部から開く片手操作しやすい麻雀牌ピッカー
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="max-h-[86vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white px-4 pt-4 pb-6 shadow-2xl">
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
            {subtitle !== undefined && (
              <p className="mt-0.5 text-xs text-slate-600">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 min-w-10 rounded-full bg-slate-100 px-3 text-sm font-bold text-slate-700 hover:bg-slate-200"
          >
            閉じる
          </button>
        </div>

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
                  return (
                    <div
                      key={tile}
                      className="flex items-center justify-center rounded-xl bg-slate-50 py-1"
                    >
                      <MahjongTile
                        tile={tile}
                        size="sm"
                        disabled={forbidden}
                        selected={selectedTile === tile}
                        onClick={() => onSelect(tile)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
