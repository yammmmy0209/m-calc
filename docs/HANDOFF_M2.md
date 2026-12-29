# M2 引き継ぎメモ（vision-core・初心者向け Web UI）

## 実装したパッケージ・画面
- `@mahjong/vision-core`（`packages/vision-core`, `lib: ["ES2022"]` のみ・DOM/React 非依存）:
  - `types.ts`: `TileDetector<TImageInput>`, `NormalizedBox`, `TileDetection`, `HandLayoutAnalyzer`, 4種警告型。
  - `yoloPostprocess.ts`: `[1, 4+38, 8400]` パース、レターボックス逆変換、クラス別 NMS、低信頼度時の上位 2〜3 候補保持。
  - `handLayout.ts`（`DefaultHandLayoutAnalyzer`）: 等方座標変換、2パス 2D PCA 主軸ソート、垂直外れ値除去、横倒し/背面 `back`/加槓対応の副露抽出、和了牌分離、4種警告生成。
  - `stabilizer.ts`: 将来の Expo 用 `FrameStabilizer`（IoU トラック多数決・安定判定）。
- `@mahjong/web`（`apps/web`, Vite + React + TypeScript + Tailwind CSS v4）:
  - Step 1（`CaptureStep.tsx`）: 横長ガイド枠カメラ・アルバム選択・手動入力切替・モック 4 シナリオ実行。
  - Step 2（`HandReviewStep.tsx`）: 門前/和了牌/鳴き分離表示、元画像比較トグル、4種警告リカバリー UI（赤枠上位候補ピッカー・不足牌追加・1タップ和了牌変更・鳴き 4 択確認）。
  - Step 3（`RoundContextStep.tsx`）: 必須場況の明示選択ガード、ドラ/裏ドラ表示牌ピッカー（四麻 `9m→1m`・三麻 `1m→9m` 自動反映）、三麻抜きドラ（北）カウンター。
  - Step 4（`ScoreResultStep.tsx`）: 申告フレーズ＆「誰がいくら払うか」最優先カード、成立役・ドラ・噛み砕いた符内訳シート。
  - 共通 UI: 自前 SVG 麻雀牌（`MahjongTile.tsx`）、`HelpTip.tsx`、`TilePickerSheet.tsx`、`SettingsModal.tsx`（CC BY 4.0 帰属表記含む）。

## アダプター構成とモック切替方法
- `apps/web/src/adapters/` にブラウザ固有処理を隔離: `mockTileDetector.ts`, `detectorFactory.ts`, `imageAdapter.ts`（長辺 1280px 以下リサイズ＋`finally` 解放）, `storageAdapter.ts`。
- 切替方法: `VITE_DETECTOR_MODE=mock`（既定）で `MockTileDetector` を使用（UI 上で `normal_closed` / `melds_ankan` / `low_conf_uncertain` / `missing_tiles` の 4 シナリオ切替可）。M3 の ONNX 統合は `detectorFactory.ts` の `onnx` 分岐へ接続する。

## テスト・ブラウザ検証結果
- `pnpm typecheck`: 4/4 パッケージパス。`pnpm build`: 4/4 パス。
- `pnpm test`: 全 46 件パス（`model-assets` 4 / `mahjong-core` 29 / `vision-core` 10 / `web` 3）。
- Browser Agent（390×844px, `VITE_DETECTOR_MODE=mock`）: 初期表示・横スクロールなし・手動遷移・通常門前（場況ガード→`9m`表示牌→実ドラ`1m`→7,700点＆内訳）・低信頼度/枚数不足リカバリー・三麻（`1m→9m`・抜きドラ）全 PASS、JS Console Error 0 件（初回 favicon 404 はインライン SVG favicon 追加で解消）。

## 次セッション（M3+M4）への残課題
- `ml/train_and_export.py` による YOLO11n 学習・FP16/FP32 ONNX 出力と `OnnxWebTileDetector` の実装・`detectorFactory.ts` 接続。
- PWA 化（Service Worker・マニフェスト・ONNX モデル背景キャッシュ＋進捗バー）と実機スマホ推論速度検証。
