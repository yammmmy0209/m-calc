# 自律実装 完了レポート（M1〜M4 最終検証）

本ドキュメントは、`docs/SPEC.md`（v1.1）および `AGENTS.md`・`.agents/rules/` に準拠して完走した **M1〜M4** の成果物、テスト・本番ビルド検証結果、自律判断した設計事項、残課題、および学習済み `.onnx` モデルを配置して本番認識を有効化する 3 ステップ手順をまとめた最終レポートです。

---

## 1. マイルストーン別コミット履歴・検証結果サマリー

| マイルストーン | コミットハッシュ | 主な実装内容 | 検証結果 |
| :--- | :--- | :--- | :--- |
| **M1: 基盤＆計算エンジン** | `09468b8` | モノレポ基盤（`pnpm` + `Turborepo`）、`@mahjong/model-assets`（38 クラス定義）、`@mahjong/mahjong-core`（四麻/三麻・ドラ自動算出・高点法・符/役計算） | `typecheck` / `test`（33 件）/ `build` 全件パス |
| **M2: 後処理＆初心者向け UI** | `42dd181` | `@mahjong/vision-core`（YOLO パーサー・NMS・2D PCA レイアウト解析・暗槓/加槓対応・`FrameStabilizer`）、`@mahjong/web` 4 ステップ UI（`MockTileDetector` 4 シナリオ連携） | `typecheck` / `test`（46 件）/ `build` / Browser 390×844px 全件パス |
| **M3: ONNX 統合＆ML パイプライン** | `112faf8` | `OnnxWebTileDetector`・`onnxWorker.ts`（Web Worker）・`onnxPreprocess.ts`（`versions.json` 動的参照・WebGPU/FP16 → WASM/FP32 フォールバック・`finally` 解放）、0 枚/失敗時リカバリー導線、`ml/requirements.txt`・`ml/train_and_export.py` | `typecheck` / `test`（50 件）/ `build` / Python 構文チェック全件パス |
| **M4: PWA・オフライン＆詳細ルール設定** | 本レポート同梱コミット（`feat: complete M4 PWA offline support and rule settings`） | `vite-plugin-pwa`（Manifest・SVG/PNG アイコン・Service Worker）、`modelCacheAdapter.ts`（`modelVersion` 連動キャッシュ＆進捗バー）、詳細ローカルルール設定モーダル（全 11 項目・標準/フリー雀荘/Mリーグ/三麻プリセット・即時再計算・`localStorage` 永続化）、CC BY 4.0 帰属表記・ルート `README.md` | `typecheck` / `test`（54 件）/ `build` / Phase 2 静的互換性チェック / Browser 本番オフライン検証 全件パス |

### 最終テスト・ビルド結果（M4 完了時点）

- **`pnpm typecheck`**: 全 4 パッケージ（7 タスク）PASS
- **`pnpm test`**: 全 54 件 PASS
  - `@mahjong/model-assets`: 4 件 PASS（38 クラス・`0b→back` 正規化・`versions.json` 前処理＆入出力テンソル名＆CC BY 4.0）
  - `@mahjong/mahjong-core`: 29 件 PASS（ドラ折り返し・符計算・役判定・高点法・四麻/三麻バリデーション）
  - `@mahjong/vision-core`: 10 件 PASS（YOLO 後処理＆NMS・レイアウト解析・`FrameStabilizer`）
  - `@mahjong/web`: 11 件 PASS（モック E2E 3 件・ONNX 前処理/モックセッション/フォールバック/Tensor `finally` 解放 4 件・バックグラウンドキャッシュ/切り上げ満貫/連風牌雀頭/ストレージ永続化 4 件）
- **`pnpm build`**: 全 4 パッケージ PASS
  - PWA Service Worker 生成確認：`dist/sw.js`、`dist/workbox-*.js`、`dist/manifest.webmanifest`、`dist/icons/{icon.svg,icon-192.png,icon-512.png,apple-touch-icon.png}`
  - 初期プリキャッシュは軽量 UI シェルのみ 17 エントリ（約 842 KiB）。巨大な `*.wasm`（約 29.5 MB）および `*.onnx` は初期プリキャッシュから除外し、ランタイムキャッシュ（`CacheFirst`）＋バックグラウンドキャッシュへ分離。

### Phase 2（Expo 移行）互換性の静的チェック結果

- `packages/mahjong-core/tsconfig.json` / `packages/vision-core/tsconfig.json`: ともに `"lib": ["ES2022"]`, `"types": []` のみ（`DOM` なし）。
- `packages/mahjong-core/src`・`packages/vision-core/src` に対する DOM / React / ブラウザ API 参照 grep 結果：**0 件（`ZERO_DOM_OR_REACT_REFS_OK`）**。
- パッケージ依存方向：`apps/web` → `packages/vision-core` → `packages/mahjong-core`（一方向のみ、逆依存・循環依存なし）。

### Browser Agent 本番ビルド検証結果（`vite preview` / 390×844px）

| 検証項目 | 結果 | 確認内容 |
| :--- | :---: | :--- |
| **初期表示・Service Worker 有効化** | **PASS** | 横スクロールなし、下部に控えめなモデル／オフラインステータスバー表示。初回取得後に Offline リロードで HTML/JS/CSS/manifest/SVG すべて SW キャッシュから 200 起動。 |
| **Offline リロード＋手動入力点数計算** | **PASS** | Offline 状態でリロード後、手動入力（サンプル手牌＋表ドラ表示牌 `9m` → 実ドラ `1m`）から子ロン **4翻 30符 7,700点** まで完走。 |
| **切り上げ満貫 OFF→ON 即時反映** | **PASS** | Step 4 から歯車モーダルで切り上げ満貫を ON にした直後、画面遷移なしで **7,700点 → 8,000点（満貫）** へ即時更新。 |
| **連風牌雀頭 4符→2符 即時反映** | **PASS** | 東場東家・東雀頭の手牌（親リーチロン）で **50符 2,400点 → 40符 2,000点** へ即時更新。 |
| **設定の `localStorage` 永続化** | **PASS** | ページリロード後、再度設定モーダルを開き「切り上げ満貫 ON」「連風牌の雀頭 2符」の保持を確認。 |
| **CC BY 4.0 帰属表記** | **PASS** | 設定モーダル内「このアプリについて / ライセンス」に `majmaster/master-oez61 (v7)`・作者 `majmaster`・Roboflow Universe URL・`CC BY 4.0` を確認。 |
| **Console Error 件数** | **PASS** | **0 件**（`error` レベル 0 件）。 |

---

## 2. 自律判断した仕様・UI 決定事項

1. **`versions.json` への入出力テンソル名追加（ハードコード排除）**
   - `packages/model-assets/versions.json` の `preprocess` に `inputTensorName: "images"`・`outputTensorName: "output0"` を追加し、`OnnxWebTileDetector` および `onnxWorker.ts` はすべて `MODEL_VERSIONS` から動的参照（さらに実行時の `session.inputNames[0]` / `session.outputNames[0]` へ安全フォールバック）する設計としました。
2. **FP16 ONNX の I/O 型互換性と自動フォールバック**
   - `ml/train_and_export.py` では `onnxconverter_common.float16.convert_float_to_float16(..., keep_io_types=True)` を採用し、内部重み・演算を FP16 化しつつ入出力テンソルを `float32` に保つことで WebGPU / Safari 環境での互換性を最大化しました。さらに、`onnxWebDetector.ts` / `onnxWorker.ts` 側でも `float16` 入出力テンソルを返すモデルに遭遇した場合の IEEE-754 変換フォールバックを実装しています。
3. **モデル未配置時の 404 コンソールエラー防止（`public/models/manifest.json` 導入）**
   - 実 `.onnx` モデル未配置状態でバックグラウンドキャッシュが直接 `.onnx` を `fetch` すると、ブラウザが HTTP 404 の Console Error を出力します。これを防ぐため、軽量な `apps/web/public/models/manifest.json`（未配置時は `modelsReady: false`、`train_and_export.py` 実行時に `modelsReady: true` へ自動更新）を先に確認する設計としました。これにより、モデル未配置時でも Console Error 0 件を維持しつつ、`modelVersion` 連動キャッシュ整理とオフライン状態表示がクリーンに動作します。
4. **Step 4 点数結果のリアクティブ即時再計算**
   - `App.tsx` で `calculatedOutcome` を `useMemo([hand, calculatedContext, rule])` として導出することで、点数結果画面（Step 4）を表示したまま歯車アイコンからローカルルール（切り上げ満貫や連風牌の雀頭など）を変更した際、画面を戻すことなく即座に点数と符内訳が再計算される UX としました。
5. **フリー雀荘プリセットの追加と全 11 項目の初心者向け説明**
   - `SettingsModal.tsx` に「標準（四麻）」「フリー雀荘」「Mリーグ風」「標準（三麻）」の 4 プリセットを配置し、適用中プリセットをバッジ強調する一方、`RuleConfig` 全 11 項目すべてを平易な説明と `?` ミニ解説付きで個別カスタマイズ可能にしました。

---

## 3. 残課題・環境制約事項

- **実モデルの学習と実写精度・速度計測（実機スマホ）**
  - 本セッションの自律実行ルールに従い、Python での YOLO11n 学習（`ml/train_and_export.py` の実行）は実施しておらず、`apps/web/public/models/` に実 `.onnx` バイナリは未配置です。
  - 実機スマートフォン（iOS Safari / Android Chrome）での実写手牌認識精度および推論速度目標（WebGPU ≤ 300ms、WASM ≤ 1,200ms）の計測は、下記 3 ステップ手順で `.onnx` を配置した後に実施してください。
- **WebGPU 非対応環境への対応**
  - WebGPU 非対応ブラウザやシェーダー初期化失敗時は、自動で WASM + FP32（シングルスレッド構成により COOP/COEP ヘッダーなしの静的ホスティングでも動作）へフォールバックします。
- **軽微なブラウザ警告（非エラー）**
  - `<meta name="apple-mobile-web-app-capable" content="yes">` に対し Chromium 系で 1 件の非推奨 `warn` が出力されます（iOS Safari 互換維持のため残置。Console Error は 0 件）。

---

## 4. 学習済み `.onnx` を配置して本番認識を有効化する 3 ステップ手順

### Step 1: YOLO11n の学習と ONNX (FP16 / FP32) エクスポート

GPU 付き Python 環境で依存関係をインストールし、`ml/train_and_export.py` を実行します（事前に Roboflow API キーを設定してください）。

```bash
pip install -r ml/requirements.txt
export ROBOFLOW_API_KEY="YOUR_ROBOFLOW_API_KEY"
python ml/train_and_export.py --epochs 80 --batch 32 --model-version 1.0.0
```

このコマンド 1 回で以下が自動生成・配置されます：
- `apps/web/public/models/mahjong-yolo11n-fp16.onnx`（WebGPU 用）
- `apps/web/public/models/mahjong-yolo11n-fp32.onnx`（WASM フォールバック用）
- `apps/web/public/models/manifest.json`（`modelsReady: true` に自動更新）
- `packages/model-assets/labels.json` / `packages/model-assets/versions.json`（入出力テンソル名・SHA-256・`modelVersion` 自動反映）

> **注意**: 実行ログに表示される `data.yaml` のクラス一覧（特に字牌 `1z`〜`7z`＝東南西北白發中）の並びを必ず目視確認してください。

### Step 2: 検出器モードを `onnx` へ切替

`apps/web/.env.production` を作成（または CI/CD の環境変数へ設定）し、検出器モードを `onnx` に設定します。

```bash
VITE_DETECTOR_MODE=onnx
```

### Step 3: 検証ビルドして静的ホスティングへデプロイ

```bash
pnpm typecheck && pnpm test && pnpm build
```

生成された `apps/web/dist/` を Cloudflare Pages・Vercel・Netlify・GitHub Pages などの HTTPS 静的ホスティングへ公開すると、初回アクセス時にバックグラウンドで端末に適した ONNX モデル（WebGPU 端末は FP16、それ以外は FP32）が Cache API へ自動保存され、オフラインでもカメラ認識〜点数計算まで完結します。
