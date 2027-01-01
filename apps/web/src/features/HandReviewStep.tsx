import {
  getTileName,
  type MeldType,
  type PlayerCount,
  type TileCode,
} from '@mahjong/mahjong-core';
import type { TileCandidate } from '@mahjong/vision-core';
import { useId, useState } from 'react';
import type { CapturedImage } from '../adapters/detectorTypes.js';
import { HelpTip } from '../components/HelpTip.js';
import { MahjongTile } from '../components/MahjongTile.js';
import {
  TilePickerSheet,
  type PreviewTileTarget,
} from '../components/TilePickerSheet.js';
import {
  appendTileToHand,
  countBaseTileUsage,
  countExactTileUsage,
  createEditableTile,
  deriveCurrentWarnings,
  getClosedAndWinCount,
  getExpectedClosedAndWinCount,
  hasSanmaViolations,
  removeLastTileFromHand,
  removeTileFromHand,
  type EditableHandState,
  type EditableMeld,
  type EditableTile,
} from '../types/handEditor.js';
import { cn } from '../utils/cn.js';

export interface HandReviewStepProps {
  readonly hand: EditableHandState;
  readonly capturedImage: CapturedImage | null;
  readonly playerCount: PlayerCount;
  readonly onChangeHand: (next: EditableHandState) => void;
  readonly onRetake: () => void;
  readonly onProceed: () => void;
}

type PickerTarget =
  | { readonly kind: 'closed'; readonly index: number }
  | { readonly kind: 'win' }
  | { readonly kind: 'add_closed' }
  | { readonly kind: 'meld_tile'; readonly meldId: string; readonly tileIndex: number }
  | { readonly kind: 'add_meld_base'; readonly meldType: MeldType };

const MELD_LABEL: Readonly<Record<MeldType, string>> = {
  pon: 'ポン（同じ牌3枚）',
  chi: 'チー（連番3枚）',
  minkan: '明槓（鳴いたカン4枚）',
  kakan: '加槓（ポンに追加したカン4枚）',
  ankan: '暗槓（自分だけで作ったカン4枚）',
};

/**
 * Step 2: 手牌の確認・修正画面（横1列表示・複数枚連続入力・元画像比較トグル＆4種警告フラグ別リカバリーUI）
 */
export function HandReviewStep({
  hand,
  capturedImage,
  playerCount,
  onChangeHand,
  onRetake,
  onProceed,
}: HandReviewStepProps) {
  const [showOriginalImage, setShowOriginalImage] = useState(false);
  const [selectWinMode, setSelectWinMode] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
  const [addedHistory, setAddedHistory] = useState<readonly ('closed' | 'win')[]>([]);
  const [activeMeldMenuId, setActiveMeldMenuId] = useState<string | null>(null);
  const [showAddMeldChoice, setShowAddMeldChoice] = useState(false);
  const proceedHintId = useId();

  const warnings = deriveCurrentWarnings(hand);
  const hasCountMismatch = warnings.some((w) => w.code === 'TILE_COUNT_MISMATCH');
  const hasWinUncertain = warnings.some((w) => w.code === 'WIN_TILE_UNCERTAIN');

  const closedAndWin = getClosedAndWinCount(hand);
  const expectedClosedAndWin = getExpectedClosedAndWinCount(hand);
  const remainingTiles = Math.max(0, expectedClosedAndWin - closedAndWin);
  const sanmaViolations =
    playerCount === 3
      ? hasSanmaViolations(hand)
      : { hasForbiddenTiles: false, hasChiMeld: false };
  const hasAnySanmaViolation =
    sanmaViolations.hasForbiddenTiles || sanmaViolations.hasChiMeld;
  const canProceed =
    hand.winTile !== null &&
    closedAndWin === expectedClosedAndWin &&
    hand.melds.length * 3 + closedAndWin === 14 &&
    !hasAnySanmaViolation;

  const isContinuousAddMode = pickerTarget?.kind === 'add_closed';
  const baseTileUsage = isContinuousAddMode ? countBaseTileUsage(hand) : undefined;
  const exactTileUsage = isContinuousAddMode ? countExactTileUsage(hand) : undefined;

  const openContinuousPicker = () => {
    setAddedHistory([]);
    setPickerTarget({ kind: 'add_closed' });
  };

  const closePicker = () => {
    setAddedHistory([]);
    setPickerTarget(null);
  };

  // 門前牌の 1 枚をあがり牌に 1 タップ昇格する
  const promoteClosedTileToWin = (index: number) => {
    const target = hand.closedTiles[index];
    if (target === undefined) {
      return;
    }
    const nextClosed = hand.closedTiles.filter((_, i) => i !== index);
    if (hand.winTile !== null) {
      nextClosed.push(hand.winTile);
    }
    onChangeHand({
      ...hand,
      closedTiles: nextClosed,
      winTile: { ...target, isLowConfidence: false },
      winTileUncertain: false,
    });
    setSelectWinMode(false);
  };

  // ピッカーで牌を選んだ時の処理
  const handlePickTile = (tile: TileCode) => {
    if (pickerTarget === null) {
      return;
    }

    if (pickerTarget.kind === 'add_closed') {
      const result = appendTileToHand(hand, tile);
      if (result.addedTo !== null) {
        onChangeHand(result.hand);
        setAddedHistory((prev) => [...prev, result.addedTo!]);
      }
      return;
    }

    if (pickerTarget.kind === 'closed') {
      const nextClosed = hand.closedTiles.map((item, idx) =>
        idx === pickerTarget.index
          ? {
              ...item,
              tile,
              rawLabel: tile,
              confidence: 1,
              isLowConfidence: false,
            }
          : item,
      );
      onChangeHand({ ...hand, closedTiles: nextClosed });
    } else if (pickerTarget.kind === 'win') {
      const nextWin =
        hand.winTile !== null
          ? {
              ...hand.winTile,
              tile,
              rawLabel: tile,
              confidence: 1,
              isLowConfidence: false,
            }
          : createEditableTile(tile);
      onChangeHand({
        ...hand,
        winTile: nextWin,
        winTileUncertain: false,
      });
    } else if (pickerTarget.kind === 'meld_tile') {
      const nextMelds = hand.melds.map((m) => {
        if (m.id !== pickerTarget.meldId) {
          return m;
        }
        return {
          ...m,
          ambiguous: false,
          tiles: m.tiles.map((item, idx) =>
            idx === pickerTarget.tileIndex
              ? {
                  ...item,
                  tile,
                  rawLabel: tile,
                  confidence: 1,
                  isLowConfidence: false,
                }
              : item,
          ),
        };
      });
      onChangeHand({ ...hand, melds: nextMelds });
    } else if (pickerTarget.kind === 'add_meld_base') {
      const newMeld = buildMeldFromSeed(pickerTarget.meldType, tile);
      onChangeHand({
        ...hand,
        melds: [...hand.melds, newMeld],
      });
    }

    closePicker();
  };

  const handleRemovePreviewTile = (target: PreviewTileTarget) => {
    onChangeHand(removeTileFromHand(hand, target));
    setAddedHistory([]);
  };

  const handleUndoLastAdded = () => {
    const lastSlot = addedHistory[addedHistory.length - 1];
    onChangeHand(removeLastTileFromHand(hand, lastSlot));
    if (addedHistory.length > 0) {
      setAddedHistory((prev) => prev.slice(0, -1));
    }
  };

  const handleDeleteCurrentTarget = () => {
    if (pickerTarget === null) {
      return;
    }
    if (pickerTarget.kind === 'closed') {
      onChangeHand(removeTileFromHand(hand, { kind: 'closed', index: pickerTarget.index }));
    } else if (pickerTarget.kind === 'win') {
      onChangeHand(removeTileFromHand(hand, { kind: 'win' }));
    }
    closePicker();
  };

  // 鳴きブロックの 4 択リカバリー処理
  const handleUpdateMeldAction = (
    meldId: string,
    action: 'pon' | 'chi' | 'minkan' | 'ankan' | 'kakan' | 'unmeld',
  ) => {
    const target = hand.melds.find((m) => m.id === meldId);
    if (target === undefined) {
      setActiveMeldMenuId(null);
      return;
    }

    if (action === 'unmeld') {
      const returned = target.tiles.map((t) => ({
        ...t,
        isRotated: false,
        rawLabel: t.tile,
      }));
      onChangeHand({
        ...hand,
        closedTiles: [...hand.closedTiles, ...returned],
        melds: hand.melds.filter((m) => m.id !== meldId),
      });
      setActiveMeldMenuId(null);
      return;
    }

    const baseTile = target.tiles[0]?.tile ?? '1m';
    const nextTiles = adjustMeldTilesForType(target.tiles, action, baseTile);

    const nextMelds = hand.melds.map((m) =>
      m.id === meldId
        ? {
            ...m,
            type: action,
            tiles: nextTiles,
            ambiguous: false,
          }
        : m,
    );
    onChangeHand({ ...hand, melds: nextMelds });
    setActiveMeldMenuId(null);
  };

  // サンプル手牌を 1 タップセット
  const handleFillQuickSample = () => {
    const tiles: TileCode[] =
      playerCount === 3
        ? ['1p', '2p', '3p', '4p', '5p', '6p', '1s', '2s', '3s', '5s', '6s', '1m', '1m']
        : ['1m', '2m', '3m', '1p', '2p', '3p', '1s', '2s', '3s', '5p', '6p', '8s', '8s'];
    const winCode: TileCode = playerCount === 3 ? '7s' : '7p';
    onChangeHand({
      ...hand,
      closedTiles: tiles.map((t) => createEditableTile(t)),
      winTile: createEditableTile(winCode),
      melds: [],
      winTileUncertain: false,
    });
  };

  // ピッカー表示用メタデータ
  let pickerTitle = '牌を選ぶ';
  let pickerSubtitle: string | undefined;
  let pickerCandidates: readonly TileCandidate[] | undefined;
  let pickerSelectedTile: TileCode | null = null;
  let pickerOnDelete: (() => void) | undefined;
  let pickerOnMakeWin: (() => void) | undefined;

  if (pickerTarget?.kind === 'closed') {
    const item = hand.closedTiles[pickerTarget.index];
    pickerTitle = '手牌を修正する';
    pickerSubtitle = item?.isLowConfidence
      ? '自信が低い牌です。上位候補または一覧から正しい牌を選んでください'
      : '正しい牌をタップして入れ替えます';
    pickerCandidates = item?.isLowConfidence ? item.candidates : undefined;
    pickerSelectedTile = item?.tile ?? null;
    pickerOnDelete = handleDeleteCurrentTarget;
    pickerOnMakeWin = () => {
      promoteClosedTileToWin(pickerTarget.index);
      closePicker();
    };
  } else if (pickerTarget?.kind === 'win') {
    pickerTitle = 'あがり牌を修正する';
    pickerSubtitle = '最後にツモ・ロンした牌を選んでください';
    pickerCandidates = hand.winTile?.isLowConfidence
      ? hand.winTile.candidates
      : undefined;
    pickerSelectedTile = hand.winTile?.tile ?? null;
    pickerOnDelete = hand.winTile !== null ? handleDeleteCurrentTarget : undefined;
  } else if (pickerTarget?.kind === 'add_closed') {
    pickerTitle = '手牌を連続入力';
    pickerSubtitle = '牌をタップすると連続で追加されます（最後にあがり牌が入ります）';
  } else if (pickerTarget?.kind === 'meld_tile') {
    const meld = hand.melds.find((m) => m.id === pickerTarget.meldId);
    const item = meld?.tiles[pickerTarget.tileIndex];
    pickerTitle = '鳴き牌を修正する';
    pickerCandidates = item?.isLowConfidence ? item.candidates : undefined;
    pickerSelectedTile = item?.tile ?? null;
  } else if (pickerTarget?.kind === 'add_meld_base') {
    pickerTitle = `${MELD_LABEL[pickerTarget.meldType]} の基準牌`;
    pickerSubtitle =
      pickerTarget.meldType === 'chi'
        ? '順子のいちばん小さい数牌（例：345 なら 3）を選んでください'
        : '鳴いた牌を選んでください';
  }

  return (
    <div className="space-y-4">
      {/* ヘッダー＋元画像比較トグル */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-stone-900 text-balance">
          手牌の確認・修正
        </h2>
        {capturedImage !== null && (
          <button
            type="button"
            aria-pressed={showOriginalImage}
            onClick={() => setShowOriginalImage((prev) => !prev)}
            className={cn(
              'min-h-9 rounded-lg border px-3 text-xs font-semibold transition-colors duration-150',
              showOriginalImage
                ? 'border-emerald-800 bg-emerald-800 text-white'
                : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50',
            )}
          >
            {showOriginalImage ? '写真を隠す' : '写真を見る'}
          </button>
        )}
      </div>

      {/* 元画像比較プレビュー */}
      {showOriginalImage && capturedImage !== null && (
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-stone-900">
          <img
            src={capturedImage.dataUrl}
            alt="撮影した手牌の元画像"
            className="max-h-52 w-full object-contain"
          />
          <p className="bg-stone-800 px-3 py-1.5 text-[11px] text-stone-200">
            元画像と見比べて、違う牌があれば下からタップして修正できます
          </p>
        </div>
      )}

      {/* 三人打ちモード時の禁止牌・チー混入リカバリーバナー */}
      {hasAnySanmaViolation && (
        <div
          role="alert"
          className="space-y-1 rounded-lg border border-red-200 border-l-4 border-l-red-600 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-red-900"
        >
          {sanmaViolations.hasForbiddenTiles && (
            <p className="font-medium text-pretty">
              三人打ちでは萬子の 2〜8（赤五萬を含む）は使用できません。該当する牌をタップして修正してください。
            </p>
          )}
          {sanmaViolations.hasChiMeld && (
            <p className="font-medium text-pretty">
              三人打ちではチーはできません。「種類を変更」からポンまたは「鳴いていない」に変更してください。
            </p>
          )}
        </div>
      )}

      {/* 4種警告フラグ別リカバリーバナー */}
      {warnings.length > 0 && (
        <div className="space-y-2" aria-label="確認が必要な項目">
          {warnings.map((w) => {
            const isError =
              w.code === 'LOW_CONFIDENCE_TILES' || w.code === 'TILE_COUNT_MISMATCH';
            return (
              <div
                key={w.code}
                role="status"
                className={cn(
                  'rounded-lg border-l-4 border bg-white px-3.5 py-2.5 text-xs leading-relaxed',
                  isError
                    ? 'border-red-200 border-l-red-600 text-red-900'
                    : 'border-amber-200 border-l-amber-500 text-amber-950',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium text-pretty">{w.message}</p>
                  {w.code === 'TILE_COUNT_MISMATCH' && closedAndWin < expectedClosedAndWin && (
                    <button
                      type="button"
                      onClick={openContinuousPicker}
                      className="shrink-0 rounded-md bg-red-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors duration-150 hover:bg-red-700"
                    >
                      牌を追加
                    </button>
                  )}
                  {w.code === 'WIN_TILE_UNCERTAIN' && hand.closedTiles.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectWinMode((prev) => !prev)}
                      className="shrink-0 rounded-md bg-amber-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors duration-150 hover:bg-amber-700"
                    >
                      {selectWinMode ? '選択中' : 'タップで選ぶ'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 手牌（門前＋あがり牌）横1列セクション */}
      <section className="rounded-xl border border-stone-200 bg-white p-3.5 shadow-xs">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center">
            <h3 className="text-sm font-semibold text-stone-900 tabular-nums">
              手牌 {closedAndWin}/{expectedClosedAndWin} 枚
            </h3>
            <HelpTip
              title="手牌（門前＋あがり牌）"
              description="ポンやチーで鳴かずに持っている手牌と、右端のあがり牌（最後の 1 枚）を横 1 列に表示しています。各牌をタップすると入れ替えや削除ができます。"
            />
          </div>
          {closedAndWin > 0 && (
            <button
              type="button"
              onClick={openContinuousPicker}
              className="min-h-8 rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-800 tabular-nums transition-colors duration-150 hover:bg-stone-50"
            >
              {remainingTiles > 0 ? `＋ 追加（あと${remainingTiles}）` : '＋ 牌を追加'}
            </button>
          )}
        </div>

        {selectWinMode && (
          <p className="mb-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950">
            あがり牌にしたい牌を 1 回タップしてください
          </p>
        )}

        {closedAndWin === 0 ? (
          <div className="rounded-lg border border-dashed border-stone-300 bg-stone-50 px-4 py-7 text-center">
            <p className="text-xs text-stone-600 text-pretty">
              まだ牌が入っていません。牌ピッカーからまとめて連続入力できます。
            </p>
            <button
              type="button"
              onClick={openContinuousPicker}
              className="mt-3 min-h-11 rounded-lg bg-emerald-800 px-5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-emerald-900"
            >
              牌を連続入力する
            </button>
            <div className="mt-2.5">
              <button
                type="button"
                onClick={handleFillQuickSample}
                className="text-xs font-medium text-stone-500 underline underline-offset-2 hover:text-stone-800"
              >
                サンプル手牌で試す
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* 横1列手牌表示（門前牌 ＋ 少し空けて右端にあがり牌） */}
            <div
              data-testid="hand-single-row"
              className="flex flex-nowrap items-end gap-0.5 overflow-x-auto rounded-lg border border-stone-200 bg-stone-50 px-2 pt-2.5 pb-5"
            >
              {hand.closedTiles.map((item, idx) => (
                <div
                  key={item.id}
                  className="min-w-[18px] max-w-[38px] flex-1"
                >
                  <MahjongTile
                    tile={item.tile}
                    fluid
                    isLowConfidence={item.isLowConfidence}
                    selected={selectWinMode}
                    ariaLabel={`${getTileName(item.tile)}（${
                      selectWinMode ? 'タップしてあがり牌にする' : 'タップして修正'
                    }）`}
                    onClick={() => {
                      if (selectWinMode) {
                        promoteClosedTileToWin(idx);
                      } else {
                        setPickerTarget({ kind: 'closed', index: idx });
                      }
                    }}
                  />
                </div>
              ))}

              {/* 右端のあがり牌スロット */}
              {hand.winTile !== null ? (
                <div className="relative ml-1.5 min-w-[18px] max-w-[38px] flex-1">
                  <MahjongTile
                    tile={hand.winTile.tile}
                    fluid
                    isWinTile
                    isUncertainWin={hasWinUncertain}
                    isLowConfidence={hand.winTile.isLowConfidence}
                    ariaLabel={`あがり牌 ${getTileName(hand.winTile.tile)}（タップして修正）`}
                    onClick={() => setPickerTarget({ kind: 'win' })}
                  />
                  <span className="pointer-events-none absolute -bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-amber-600 px-1 text-[8px] leading-tight font-semibold text-white">
                    あがり
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setPickerTarget({ kind: 'win' })}
                  aria-label="あがり牌を選択"
                  className="relative ml-1.5 flex aspect-[60/84] min-w-[18px] max-w-[38px] flex-1 items-center justify-center rounded-md border-2 border-dashed border-amber-500 bg-amber-50 text-[10px] font-bold text-amber-800"
                >
                  ＋
                  <span className="pointer-events-none absolute -bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-amber-500 px-1 text-[8px] leading-tight font-semibold text-white">
                    あがり
                  </span>
                </button>
              )}
            </div>

            {/* あがり牌ステータス＆1タップ切替バー */}
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center">
                <span className="font-medium text-stone-700">
                  あがり牌：
                  <strong className="font-semibold text-stone-900">
                    {hand.winTile !== null ? getTileName(hand.winTile.tile) : '未選択'}
                  </strong>
                </span>
                <HelpTip
                  title="あがり牌とは？"
                  description="最後に自分で引いた（ツモ）か、相手から出た（ロン）1 枚の牌です。どの牌であがったかによって待ちの形や符が変わります。"
                />
              </div>
              <div className="flex items-center gap-1.5">
                {hasWinUncertain && hand.winTile !== null && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeHand({ ...hand, winTileUncertain: false })
                    }
                    className="min-h-8 rounded-lg bg-amber-600 px-2.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-amber-700"
                  >
                    この牌で確定
                  </button>
                )}
                {hand.closedTiles.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectWinMode((prev) => !prev)}
                    className={cn(
                      'min-h-8 rounded-lg px-2.5 text-xs font-semibold transition-colors duration-150',
                      selectWinMode
                        ? 'bg-stone-900 text-white'
                        : 'border border-stone-300 bg-white text-stone-700 hover:bg-stone-50',
                    )}
                  >
                    {selectWinMode ? 'キャンセル' : 'あがり牌を変更'}
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </section>

      {/* 鳴き・カン（副露）セクション */}
      <section className="rounded-xl border border-stone-200 bg-white p-3.5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center">
            <h3 className="text-sm font-semibold text-stone-900 tabular-nums">
              鳴き・カン（{hand.melds.length}組）
            </h3>
            <HelpTip
              title="鳴き（副露）・カン"
              description="相手から牌をもらったポン・チー・明槓、または同じ牌 4 枚の暗槓・加槓です。ブロックをタップすると種類を直せます。"
            />
          </div>
          {hand.melds.length < 4 && (
            <button
              type="button"
              aria-expanded={showAddMeldChoice}
              onClick={() => setShowAddMeldChoice((prev) => !prev)}
              className="min-h-8 rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-700 transition-colors duration-150 hover:bg-stone-50"
            >
              {showAddMeldChoice ? '閉じる' : '＋ 鳴きを追加'}
            </button>
          )}
        </div>

        {showAddMeldChoice && (
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-stone-100 pt-3">
            {(['pon', 'chi', 'minkan', 'ankan'] as const).map((type) => {
              const disabledInSanma = playerCount === 3 && type === 'chi';
              return (
                <button
                  key={type}
                  type="button"
                  disabled={disabledInSanma}
                  onClick={() => {
                    setShowAddMeldChoice(false);
                    setPickerTarget({ kind: 'add_meld_base', meldType: type });
                  }}
                  className={cn(
                    'min-h-10 rounded-lg border px-2.5 text-xs font-semibold transition-colors duration-150',
                    disabledInSanma
                      ? 'cursor-not-allowed border-stone-100 bg-stone-50 text-stone-300'
                      : 'border-stone-200 bg-stone-50 text-stone-800 hover:border-emerald-800 hover:bg-white',
                  )}
                >
                  {disabledInSanma ? 'チー（三麻なし）' : MELD_LABEL[type]}
                </button>
              );
            })}
          </div>
        )}

        {hand.melds.length === 0 ? (
          <p className="mt-2 text-xs text-stone-500">
            鳴き・カンはありません（門前）。
          </p>
        ) : (
          <div className="mt-3 divide-y divide-stone-200 border-t border-stone-200">
            {hand.melds.map((meld) => {
              const menuOpen = activeMeldMenuId === meld.id;
              return (
                <div
                  key={meld.id}
                  className={cn(
                    'py-3 first:pt-3 last:pb-0',
                    meld.ambiguous && '-mx-3.5 bg-amber-50/60 px-3.5',
                  )}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-800">
                      {MELD_LABEL[meld.type]}
                      {meld.ambiguous && (
                        <span className="ml-1.5 rounded bg-amber-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          要確認
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      aria-expanded={menuOpen}
                      onClick={() =>
                        setActiveMeldMenuId(menuOpen ? null : meld.id)
                      }
                      className="min-h-8 rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-700 transition-colors duration-150 hover:bg-stone-50"
                    >
                      {menuOpen ? '閉じる' : '種類を変更'}
                    </button>
                  </div>

                  <div className="flex flex-nowrap items-end gap-1 overflow-x-auto">
                    {meld.tiles.map((t, idx) => (
                      <MahjongTile
                        key={t.id}
                        tile={
                          meld.type === 'ankan' && (idx === 0 || idx === 3)
                            ? 'back'
                            : t.tile
                        }
                        size="sm"
                        rotated={t.isRotated}
                        isLowConfidence={t.isLowConfidence}
                        onClick={() =>
                          setPickerTarget({
                            kind: 'meld_tile',
                            meldId: meld.id,
                            tileIndex: idx,
                          })
                        }
                      />
                    ))}
                  </div>

                  {/* 4 択リカバリーメニュー（SPEC v1.1 §3.2 AMBIGUOUS_MELD 準拠） */}
                  {menuOpen && (
                    <div className="mt-3 grid grid-cols-2 gap-1.5 border-t border-stone-200 pt-2.5">
                      <button
                        type="button"
                        onClick={() => handleUpdateMeldAction(meld.id, 'pon')}
                        className="min-h-9 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-800 transition-colors duration-150 hover:bg-stone-50"
                      >
                        ポン（3枚同種）
                      </button>
                      <button
                        type="button"
                        disabled={playerCount === 3}
                        onClick={() => handleUpdateMeldAction(meld.id, 'chi')}
                        className={cn(
                          'min-h-9 rounded-lg border text-xs font-semibold transition-colors duration-150',
                          playerCount === 3
                            ? 'cursor-not-allowed border-stone-100 bg-stone-50 text-stone-300'
                            : 'border-stone-300 bg-white text-stone-800 hover:bg-stone-50',
                        )}
                      >
                        {playerCount === 3 ? 'チー（三麻なし）' : 'チー（3枚連番）'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateMeldAction(meld.id, 'minkan')}
                        className="min-h-9 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-800 transition-colors duration-150 hover:bg-stone-50"
                      >
                        明槓（カン4枚）
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateMeldAction(meld.id, 'ankan')}
                        className="min-h-9 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-800 transition-colors duration-150 hover:bg-stone-50"
                      >
                        暗槓（門前カン4枚）
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateMeldAction(meld.id, 'unmeld')}
                        className="col-span-2 min-h-9 rounded-lg border border-red-200 bg-red-50 text-xs font-semibold text-red-700 transition-colors duration-150 hover:bg-red-100"
                      >
                        鳴いていない（門前の手牌に戻す）
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 親指が届く固定ボトムアクションバー */}
      <div className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white">
        <div className="mx-auto max-w-md px-4 pt-2.5 pb-3">
          {!canProceed && (
            <p
              id={proceedHintId}
              className="mb-2 text-center text-xs font-medium text-stone-500 tabular-nums"
            >
              {hasAnySanmaViolation
                ? '三人打ちで使えない牌またはチーを修正すると次へ進めます'
                : `手牌＋あがり牌を ${expectedClosedAndWin} 枚（現在 ${closedAndWin} 枚）に揃えると次へ進めます`}
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onRetake}
              className={cn(
                'min-h-12 rounded-lg border px-4 text-sm font-semibold transition-colors duration-150',
                hasCountMismatch
                  ? 'border-red-300 bg-red-50 text-red-800 hover:bg-red-100'
                  : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50',
              )}
            >
              撮り直す
            </button>
            <button
              type="button"
              onClick={onProceed}
              disabled={!canProceed}
              aria-describedby={!canProceed ? proceedHintId : undefined}
              className="min-h-12 flex-1 rounded-lg bg-emerald-800 px-4 text-sm font-semibold text-white transition-colors duration-150 hover:bg-emerald-900 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500"
            >
              次へ（あがり方の入力）
            </button>
          </div>
        </div>
      </div>

      {/* 下部ボトムシート牌ピッカー（追加時は連続入力モード） */}
      <TilePickerSheet
        open={pickerTarget !== null}
        title={pickerTitle}
        subtitle={pickerSubtitle}
        playerCount={playerCount}
        candidates={pickerCandidates}
        selectedTile={pickerSelectedTile}
        continuousMode={isContinuousAddMode}
        previewClosedTiles={hand.closedTiles}
        previewWinTile={hand.winTile}
        targetCount={expectedClosedAndWin}
        baseTileUsage={baseTileUsage}
        exactTileUsage={exactTileUsage}
        onRemovePreviewTile={isContinuousAddMode ? handleRemovePreviewTile : undefined}
        onUndoLast={isContinuousAddMode ? handleUndoLastAdded : undefined}
        onDelete={pickerOnDelete}
        onMakeWinTile={pickerOnMakeWin}
        onSelect={handlePickTile}
        onClose={closePicker}
      />
    </div>
  );
}

function buildMeldFromSeed(type: MeldType, seed: TileCode): EditableMeld {
  const id = `meld-manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  if (type === 'chi') {
    const suit = seed.charAt(1);
    const rawNum = Number(seed.charAt(0));
    const num = rawNum === 0 ? 5 : rawNum;
    if (suit === 'z') {
      return {
        id,
        type: 'pon',
        ambiguous: false,
        tiles: [
          createEditableTile(seed, { isRotated: true }),
          createEditableTile(seed),
          createEditableTile(seed),
        ],
      };
    }
    const start = Math.min(7, Math.max(1, num));
    const t1 = `${start}${suit}` as TileCode;
    const t2 = `${start + 1}${suit}` as TileCode;
    const t3 = `${start + 2}${suit}` as TileCode;
    return {
      id,
      type: 'chi',
      ambiguous: false,
      tiles: [
        createEditableTile(t1, { isRotated: true }),
        createEditableTile(t2),
        createEditableTile(t3),
      ],
    };
  }

  if (type === 'minkan' || type === 'kakan') {
    return {
      id,
      type,
      ambiguous: false,
      tiles: [
        createEditableTile(seed, { isRotated: true }),
        createEditableTile(seed),
        createEditableTile(seed),
        createEditableTile(seed),
      ],
    };
  }

  if (type === 'ankan') {
    return {
      id,
      type: 'ankan',
      ambiguous: false,
      tiles: [
        createEditableTile(seed, { rawLabel: 'back' }),
        createEditableTile(seed),
        createEditableTile(seed),
        createEditableTile(seed, { rawLabel: 'back' }),
      ],
    };
  }

  return {
    id,
    type: 'pon',
    ambiguous: false,
    tiles: [
      createEditableTile(seed, { isRotated: true }),
      createEditableTile(seed),
      createEditableTile(seed),
    ],
  };
}

function adjustMeldTilesForType(
  current: readonly EditableTile[],
  type: MeldType,
  seed: TileCode,
): readonly EditableTile[] {
  if (type === 'minkan' || type === 'kakan') {
    const base: EditableTile[] = current.slice(0, 4).map((t, idx) => ({
      ...t,
      rawLabel: t.tile,
      isRotated: idx === 0,
    }));
    while (base.length < 4) {
      base.push(createEditableTile(seed));
    }
    return base;
  }

  if (type === 'ankan') {
    const base: EditableTile[] = current.slice(0, 4).map((t, idx) => ({
      ...t,
      isRotated: false,
      rawLabel: idx === 0 || idx === 3 ? ('back' as const) : t.tile,
    }));
    while (base.length < 4) {
      base.push(
        createEditableTile(seed, {
          rawLabel: base.length === 3 ? 'back' : seed,
        }),
      );
    }
    return base;
  }

  // pon / chi は 3 枚構成に揃える
  const base: EditableTile[] = current.slice(0, 3).map((t, idx) => ({
    ...t,
    rawLabel: t.tile,
    isRotated: idx === 0,
  }));
  while (base.length < 3) {
    base.push(createEditableTile(seed));
  }
  return base;
}
