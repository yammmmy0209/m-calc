import {
  getTileName,
  type MeldType,
  type PlayerCount,
  type TileCode,
} from '@mahjong/mahjong-core';
import type { TileCandidate } from '@mahjong/vision-core';
import { useState } from 'react';
import type { CapturedImage } from '../adapters/detectorTypes.js';
import { HelpTip } from '../components/HelpTip.js';
import { MahjongTile } from '../components/MahjongTile.js';
import { TilePickerSheet } from '../components/TilePickerSheet.js';
import {
  createEditableTile,
  deriveCurrentWarnings,
  type EditableHandState,
  type EditableMeld,
  type EditableTile,
} from '../types/handEditor.js';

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
 * Step 2: 手牌の確認・修正画面（元画像比較トグル＆4種警告フラグ別リカバリーUI）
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
  const [activeMeldMenuId, setActiveMeldMenuId] = useState<string | null>(null);
  const [showAddMeldChoice, setShowAddMeldChoice] = useState(false);

  const warnings = deriveCurrentWarnings(hand);
  const hasCountMismatch = warnings.some((w) => w.code === 'TILE_COUNT_MISMATCH');
  const hasWinUncertain = warnings.some((w) => w.code === 'WIN_TILE_UNCERTAIN');

  const closedAndWin = hand.closedTiles.length + (hand.winTile !== null ? 1 : 0);
  const expectedClosedAndWin = Math.max(0, 14 - hand.melds.length * 3);
  const canProceed =
    hand.winTile !== null &&
    closedAndWin === expectedClosedAndWin &&
    hand.melds.length * 3 + closedAndWin === 14;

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
    } else if (pickerTarget.kind === 'add_closed') {
      const added = createEditableTile(tile);
      if (hand.winTile === null && hand.closedTiles.length >= expectedClosedAndWin - 1) {
        onChangeHand({
          ...hand,
          winTile: added,
          winTileUncertain: false,
        });
      } else {
        onChangeHand({
          ...hand,
          closedTiles: [...hand.closedTiles, added],
        });
      }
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

    setPickerTarget(null);
  };

  const handleDeleteCurrentTarget = () => {
    if (pickerTarget === null) {
      return;
    }
    if (pickerTarget.kind === 'closed') {
      const nextClosed = hand.closedTiles.filter((_, i) => i !== pickerTarget.index);
      onChangeHand({ ...hand, closedTiles: nextClosed });
    } else if (pickerTarget.kind === 'win') {
      onChangeHand({ ...hand, winTile: null, winTileUncertain: true });
    }
    setPickerTarget(null);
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
      // 鳴いていない → 門前手牌に戻す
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

  // サンプル手牌を 1 タップセット（手動入力時の初心者サポート）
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
    pickerSubtitle =
      item?.isLowConfidence
        ? 'AI の自信が低い牌です。上位候補または下の一覧から正しい牌を選んでください'
        : '正しい牌をタップして入れ替えます';
    pickerCandidates = item?.isLowConfidence ? item.candidates : undefined;
    pickerSelectedTile = item?.tile ?? null;
    pickerOnDelete = handleDeleteCurrentTarget;
    pickerOnMakeWin = () => {
      promoteClosedTileToWin(pickerTarget.index);
      setPickerTarget(null);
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
    pickerTitle = '足りない牌を追加する';
    pickerSubtitle = '手牌に追加したい牌をタップしてください';
  } else if (pickerTarget?.kind === 'meld_tile') {
    const meld = hand.melds.find((m) => m.id === pickerTarget.meldId);
    const item = meld?.tiles[pickerTarget.tileIndex];
    pickerTitle = '鳴き牌を修正する';
    pickerCandidates = item?.isLowConfidence ? item.candidates : undefined;
    pickerSelectedTile = item?.tile ?? null;
  } else if (pickerTarget?.kind === 'add_meld_base') {
    pickerTitle = `${MELD_LABEL[pickerTarget.meldType]} の基準牌を選ぶ`;
    pickerSubtitle =
      pickerTarget.meldType === 'chi'
        ? '順子のいちばん小さい数牌（例：345 なら 3）を選んでください'
        : '鳴いた牌を選んでください';
  }

  return (
    <div className="space-y-4">
      {/* ヘッダー＋元画像比較トグル */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="text-xs font-bold text-emerald-700">STEP 2 / 4</span>
          <h2 className="text-lg font-extrabold text-slate-900">
            手牌の確認・修正
          </h2>
        </div>
        {capturedImage !== null && (
          <button
            type="button"
            onClick={() => setShowOriginalImage((prev) => !prev)}
            className={`min-h-10 rounded-full border px-3.5 text-xs font-bold transition ${
              showOriginalImage
                ? 'border-emerald-600 bg-emerald-700 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:border-emerald-500'
            }`}
          >
            {showOriginalImage ? '写真を隠す' : '写真を見る'}
          </button>
        )}
      </div>

      {/* 元画像比較プレビュー */}
      {showOriginalImage && capturedImage !== null && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 shadow-sm">
          <img
            src={capturedImage.dataUrl}
            alt="撮影した手牌の元画像"
            className="max-h-52 w-full object-contain"
          />
          <p className="bg-slate-800 px-3 py-1.5 text-[11px] text-slate-200">
            元画像と下の牌を見比べて、違う牌があればタップして直せます
          </p>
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
                className={`rounded-2xl border px-3.5 py-2.5 text-xs leading-relaxed ${
                  isError
                    ? 'border-red-200 bg-red-50 text-red-900'
                    : 'border-amber-200 bg-amber-50 text-amber-950'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold">{w.message}</p>
                  {w.code === 'TILE_COUNT_MISMATCH' && closedAndWin < expectedClosedAndWin && (
                    <button
                      type="button"
                      onClick={() => setPickerTarget({ kind: 'add_closed' })}
                      className="shrink-0 rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white"
                    >
                      ＋ 牌を追加
                    </button>
                  )}
                  {w.code === 'WIN_TILE_UNCERTAIN' && hand.closedTiles.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectWinMode((prev) => !prev)}
                      className="shrink-0 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-white"
                    >
                      {selectWinMode ? '選択中...' : 'タップで選ぶ'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 門前手牌セクション */}
      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center">
            <h3 className="text-sm font-bold text-slate-900">
              手牌（門前） {hand.closedTiles.length} 枚
            </h3>
            <HelpTip
              title="門前（メンゼン）の手牌"
              description="ポンやチーで鳴かずに自分の手元に伏せて持っている牌です。牌をタップすると入れ替えや削除ができます。"
            />
          </div>
          <div className="flex items-center gap-1.5">
            {hand.closedTiles.length === 0 && hand.winTile === null && (
              <button
                type="button"
                onClick={handleFillQuickSample}
                className="min-h-9 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-bold text-emerald-800"
              >
                サンプル入力
              </button>
            )}
            <button
              type="button"
              onClick={() => setPickerTarget({ kind: 'add_closed' })}
              className="min-h-9 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white shadow-sm active:scale-95"
            >
              ＋ 牌を追加
            </button>
          </div>
        </div>

        {selectWinMode && (
          <p className="mb-3 rounded-xl bg-amber-100 px-3 py-2 text-xs font-bold text-amber-950">
            あがり牌にしたい牌を 1 回タップしてください（1 タップで切り替わります）
          </p>
        )}

        {hand.closedTiles.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center">
            <p className="text-xs font-medium text-slate-600">
              まだ牌が入っていません。「＋ 牌を追加」から手牌を選んでください。
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {hand.closedTiles.map((item, idx) => (
              <MahjongTile
                key={item.id}
                tile={item.tile}
                size="sm"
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
            ))}
          </div>
        )}
      </section>

      {/* あがり牌セクション */}
      <section
        className={`rounded-3xl border p-4 shadow-sm ${
          hasWinUncertain
            ? 'border-amber-300 bg-amber-50/60'
            : 'border-amber-200 bg-white'
        }`}
      >
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center">
            <h3 className="text-sm font-bold text-slate-900">あがり牌（最後の 1 枚）</h3>
            <HelpTip
              title="あがり牌とは？"
              description="最後に自分で引いた（ツモ）か、相手から出た（ロン）1 枚の牌です。どの牌であがったかによって待ちの形や符が変わります。"
            />
          </div>
          {hand.closedTiles.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectWinMode((prev) => !prev)}
              className={`min-h-9 rounded-xl px-3 text-xs font-bold transition ${
                selectWinMode
                  ? 'bg-amber-600 text-white'
                  : 'border border-amber-300 bg-white text-amber-900'
              }`}
            >
              {selectWinMode ? '変更をキャンセル' : '手牌から 1 タップ変更'}
            </button>
          )}
        </div>

        <div className="flex items-center gap-4">
          {hand.winTile !== null ? (
            <MahjongTile
              tile={hand.winTile.tile}
              size="lg"
              isWinTile
              isUncertainWin={hasWinUncertain}
              isLowConfidence={hand.winTile.isLowConfidence}
              showCaption
              onClick={() => setPickerTarget({ kind: 'win' })}
            />
          ) : (
            <button
              type="button"
              onClick={() => setPickerTarget({ kind: 'win' })}
              className="flex h-16 w-14 flex-col items-center justify-center rounded-xl border-2 border-dashed border-amber-400 bg-amber-50 text-xs font-bold text-amber-800"
            >
              ＋選択
            </button>
          )}
          <div className="text-xs leading-relaxed text-slate-600">
            {hand.winTile !== null ? (
              <>
                <p className="font-bold text-slate-900">
                  現在のあがり牌：{getTileName(hand.winTile.tile)}
                </p>
                <p className="mt-0.5">
                  牌をタップして種類を変更するか、上のボタンで手牌の中から 1 タップで切り替えられます。
                </p>
                {hasWinUncertain && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeHand({ ...hand, winTileUncertain: false })
                    }
                    className="mt-2 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white"
                  >
                    この牌であがりで確定する
                  </button>
                )}
              </>
            ) : (
              <p>最後にあがった 1 枚を選んでください。</p>
            )}
          </div>
        </div>
      </section>

      {/* 鳴き・カン（副露）セクション */}
      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center">
            <h3 className="text-sm font-bold text-slate-900">
              鳴き・カン（{hand.melds.length} 組）
            </h3>
            <HelpTip
              title="鳴き（副露）・カン"
              description="相手から牌をもらったポン・チー・明槓、または同じ牌 4 枚の暗槓・加槓です。ブロックをタップすると種類を直せます。"
            />
          </div>
          {hand.melds.length < 4 && (
            <button
              type="button"
              onClick={() => setShowAddMeldChoice((prev) => !prev)}
              className="min-h-9 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-700"
            >
              ＋ 鳴きを追加
            </button>
          )}
        </div>

        {showAddMeldChoice && (
          <div className="mb-3 grid grid-cols-2 gap-2 rounded-2xl bg-slate-50 p-2.5">
            {(['pon', 'chi', 'minkan', 'ankan'] as const).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  setShowAddMeldChoice(false);
                  setPickerTarget({ kind: 'add_meld_base', meldType: type });
                }}
                className="min-h-10 rounded-xl border border-slate-200 bg-white px-2 text-xs font-bold text-slate-800 hover:border-emerald-500"
              >
                {MELD_LABEL[type]}
              </button>
            ))}
          </div>
        )}

        {hand.melds.length === 0 ? (
          <p className="text-xs text-slate-500">
            鳴き・カンはありません（門前）。必要な場合のみ「＋ 鳴きを追加」を押してください。
          </p>
        ) : (
          <div className="space-y-2.5">
            {hand.melds.map((meld) => {
              const menuOpen = activeMeldMenuId === meld.id;
              return (
                <div
                  key={meld.id}
                  className={`rounded-2xl border p-3 ${
                    meld.ambiguous
                      ? 'border-amber-400 bg-amber-50/70'
                      : 'border-slate-200 bg-slate-50/70'
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      {MELD_LABEL[meld.type]}
                      {meld.ambiguous && (
                        <span className="ml-1.5 rounded bg-amber-500 px-1.5 py-0.5 text-[10px] text-white">
                          要確認
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveMeldMenuId(menuOpen ? null : meld.id)
                      }
                      className="min-h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-700"
                    >
                      {menuOpen ? '閉じる' : '種類を確認・変更'}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-end gap-1">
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
                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-200 pt-2.5">
                      <button
                        type="button"
                        onClick={() => handleUpdateMeldAction(meld.id, 'pon')}
                        className="min-h-10 rounded-xl border border-emerald-200 bg-white text-xs font-bold text-slate-800"
                      >
                        ポン（3枚同種）
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateMeldAction(meld.id, 'chi')}
                        className="min-h-10 rounded-xl border border-emerald-200 bg-white text-xs font-bold text-slate-800"
                      >
                        チー（3枚連番）
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateMeldAction(meld.id, 'minkan')}
                        className="min-h-10 rounded-xl border border-emerald-200 bg-white text-xs font-bold text-slate-800"
                      >
                        明槓（カン4枚）
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateMeldAction(meld.id, 'ankan')}
                        className="min-h-10 rounded-xl border border-emerald-200 bg-white text-xs font-bold text-slate-800"
                      >
                        暗槓（門前カン4枚）
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateMeldAction(meld.id, 'unmeld')}
                        className="col-span-2 min-h-10 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700"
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

      {/* 下部アクションボタン */}
      <div className="flex gap-2.5 pt-1">
        <button
          type="button"
          onClick={onRetake}
          className={`min-h-12 rounded-2xl border px-4 text-sm font-bold ${
            hasCountMismatch
              ? 'border-red-300 bg-red-50 text-red-800'
              : 'border-slate-300 bg-white text-slate-700'
          }`}
        >
          撮り直す
        </button>
        <button
          type="button"
          onClick={onProceed}
          disabled={!canProceed}
          className="flex-1 min-h-12 rounded-2xl bg-emerald-700 px-4 text-base font-bold text-white shadow transition hover:bg-emerald-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
        >
          次へ（あがり方の入力）
        </button>
      </div>

      {!canProceed && (
        <p className="text-center text-xs font-medium text-slate-500">
          門前＋あがり牌を {expectedClosedAndWin} 枚（現在 {closedAndWin} 枚）に揃えると次へ進めます
        </p>
      )}

      {/* 下部ボトムシート牌ピッカー */}
      <TilePickerSheet
        open={pickerTarget !== null}
        title={pickerTitle}
        subtitle={pickerSubtitle}
        playerCount={playerCount}
        candidates={pickerCandidates}
        selectedTile={pickerSelectedTile}
        onDelete={pickerOnDelete}
        onMakeWinTile={pickerOnMakeWin}
        onSelect={handlePickTile}
        onClose={() => setPickerTarget(null)}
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
      // 字牌は順子にできないためポン相当の 3 枚で安全生成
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

  const count = type === 'pon' ? 3 : 4;
  const tiles: EditableTile[] = [];
  for (let i = 0; i < count; i++) {
    tiles.push(
      createEditableTile(seed, {
        isRotated: type !== 'ankan' && i === 0,
        rawLabel: type === 'ankan' && (i === 0 || i === 3) ? 'back' : seed,
      }),
    );
  }
  return {
    id,
    type,
    ambiguous: false,
    tiles,
  };
}

function adjustMeldTilesForType(
  current: readonly EditableTile[],
  nextType: MeldType,
  baseTile: TileCode,
): EditableTile[] {
  const desiredCount = nextType === 'pon' || nextType === 'chi' ? 3 : 4;
  if (nextType === 'chi') {
    const built = buildMeldFromSeed('chi', baseTile);
    return [...built.tiles];
  }
  const result: EditableTile[] = [];
  for (let i = 0; i < desiredCount; i++) {
    const existing = current[i];
    const tileCode = nextType === 'pon' || nextType === 'minkan' || nextType === 'ankan' || nextType === 'kakan'
      ? baseTile
      : (existing?.tile ?? baseTile);
    result.push(
      createEditableTile(tileCode, {
        id: existing?.id,
        isRotated: nextType !== 'ankan' && i === 0,
        rawLabel: nextType === 'ankan' && (i === 0 || i === 3) ? 'back' : tileCode,
        isLowConfidence: false,
      }),
    );
  }
  return result;
}
