# 麻雀カメラ点数計算アプリ

手牌をスマートフォンで撮影するだけで、牌の自動認識から役判定・符計算・支払い点数の算出までをブラウザ内で完結（オフライン対応）する麻雀初心者向け PWA アプリです。  
専門用語に詳しくなくてもステップに沿ってタップするだけで、「誰から何点もらうか」と「なぜその点数になるのか」の内訳をわかりやすく確認できます。

## スクリーンショット

| 1. 撮影画面 | 2. 手牌修正画面 | 3. 点数結果画面 |
| :---: | :---: | :---: |
| <img src="docs/images/screenshot-1-capture.png" width="240" alt="撮影画面" /> | <img src="docs/images/screenshot-2-review.png" width="240" alt="手牌修正画面" /> | <img src="docs/images/screenshot-3-result.png" width="240" alt="点数結果画面" /> |

---

## 主な特徴

- **端末内完結 & プライバシー保護**
  - `ONNX Runtime Web` と Web Worker を使い、ブラウザ内で牌認識を実行します。撮影した手牌の写真を外部サーバーへ送信することはありません。
- **オフライン動作（PWA 対応）**
  - Service Worker（`vite-plugin-pwa`）によるアプリシェルキャッシュに加え、`versions.json` の `modelVersion` に連動して ONNX モデルをバックグラウンドで Cache API に永続保存します。初回読み込み後はオフライン環境でも起動・計算できます。
- **初心者向けステップ誘導 UI**
  - **誤認識牌のワンタップ修正**: 確信度が低い牌や和了牌・副露の曖昧箇所を警告表示し、牌ピッカーから 1 タップで修正できます（元写真との比較トグル付き）。
  - **ドラ表示牌からの自動変換**: 卓上に見えている「ドラ表示牌」をそのまま選ぶだけで、実際のドラ牌への変換と手牌内の枚数カウントを自動で行います。
  - **役・符の内訳解説**: 必須場況（親/子・ツモ/ロン・リーチ・場風/自風）を明示的に選択するガードを備え、結果画面では申告用フレーズに加えて成立役の説明や符計算の内訳を噛み砕いて表示します。
- **四麻・三麻および詳細ローカルルール設定**
  - トップ画面から四人打ち・三人打ちを即座に切り替え可能。三麻時は萬子 `2m`〜`8m` の自動除外、北抜きドラ、ドラ表示牌の折り返し（`1m` → `9m`）に対応します。
  - ワンタッププリセット（標準（四麻）／フリー雀荘／Mリーグ風／標準（三麻））に加え、以下の **11 項目** を個別にカスタマイズして `localStorage` に永続化できます：
    - ゲーム形式（四人打ち / 三人打ち）、切り上げ満貫、赤ドラ、食いタン、連風牌の雀頭（4 符 / 2 符）、食い平和形ロン（30 符切り上げ / 20 符扱い）、数え役満、ダブル役満、役満の複合、三麻ツモ損（あり / なし）、1 本場あたりの点数（300 点 / 200 点）

---

## アーキテクチャ & 技術スタック

### 3 層モノレポ構成と Phase 2（Expo 移行）を見据えた設計

`pnpm workspaces` + `Turborepo` によるモノレポ構成を採用し、依存方向を **`apps/*` → `packages/vision-core` → `packages/mahjong-core`** の一方向のみに制限しています。

将来の React Native（Expo + `react-native-vision-camera`）移行時にコアロジックを 100% 再利用できるよう、`packages/mahjong-core` と `packages/vision-core` は **DOM / ブラウザ API / React への依存を完全に排除した Pure TypeScript**（`lib: ["ES2022"]` のみ）で実装し、プラットフォーム固有処理（カメラ・Canvas・ONNX Web・Cache API・`localStorage`）は `apps/web/src/adapters/` に隔離しています。推論アダプターと `vision-core` の境界は `0.0〜1.0` の正規化座標と `imageAspectRatio` に統一しています。

```text
┌──────────────────────────────────────────────────────────┐
│  apps/web  (@mahjong/web)                                │
│  React 19 UI / PWA / ONNX Web + Worker / Camera Adapter  │
└───────────────────────────┬──────────────────────────────┘
                            │ 正規化座標 (0.0〜1.0) + imageAspectRatio
                            ▼
┌──────────────────────────────────────────────────────────┐
│  packages/vision-core  (@mahjong/vision-core)  [Pure TS] │
│  YOLO 生出力パース・NMS / 2D PCA レイアウト解析 / 安定化 │
└───────────────┬──────────────────────────┬───────────────┘
                │                          │
                ▼                          ▼
┌──────────────────────────────┐  ┌────────────────────────┐
│ packages/mahjong-core        │  │ packages/model-assets  │
│ (@mahjong/mahjong-core)      │  │ (@mahjong/model-assets)│
│ [Pure TS]                    │  │ labels.json (38クラス) │
│ 四麻・三麻 点数/符/役/ドラ   │  │ versions.json          │
└──────────────────────────────┘  └────────────────────────┘
```

### 主要技術スタック

| カテゴリ | 採用技術 | バージョン / 備考 |
| :--- | :--- | :--- |
| **モノレポ / ビルド** | pnpm workspaces, Turborepo, TypeScript | `pnpm 12.31.0`, `turbo ^2.5.0`, `TypeScript ^5.8.0` |
| **フロントエンド UI** | React, Vite, Tailwind CSS | `React ^19.0.0`, `Vite ^6.2.0`, `Tailwind CSS ^4.1.0` |
| **PWA / オフライン** | vite-plugin-pwa, Workbox | `vite-plugin-pwa ^2.0.0`, `workbox-window ^7.4.1` |
| **ブラウザ内 AI 推論** | ONNX Runtime Web, Web Worker | `onnxruntime-web ^1.31.1`（WebGPU / WASM） |
| **テスト** | Vitest | `vitest ^3.1.0`（全パッケージに単体テストを併設） |
| **モデル学習（ML）** | Python, Ultralytics YOLO11, ONNX | `ml/train_and_export.py`（FP32 / FP16 エクスポート） |

---

## セットアップ & 起動方法

### 前提環境

- **Node.js**: `>= 20`
- **pnpm**: `12.31.0`（Corepack 等で有効化）

### インストール

```bash
pnpm install
```

### Mock モードでの起動（モデル未配置でもすぐ試せる手順）

ONNX モデルファイルがない環境や UI の動作確認時は、`MockTileDetector` を使用してサンプル手牌の認識から点数計算までの全フローを試せます。

1. `apps/web/.env.local` で検出器モードを `mock` に設定します（`.env.local` 未作成・未設定時の既定値も `mock` です）：
   ```bash
   VITE_DETECTOR_MODE=mock
   ```
2. 開発サーバーを起動します：
   ```bash
   pnpm dev
   ```
   ブラウザで `http://localhost:5173` を開いて動作を確認できます。

### 実モデル（ONNX）での起動手順

ブラウザ内で実際の YOLO11s ONNX モデルによる牌認識を行う手順です。

1. **モデルファイルとメタデータの配置**
   - `apps/web/public/models/` に以下のファイルを配置します：
     - `mahjong-yolo11s-fp16.onnx`（WebGPU 用）
     - `mahjong-yolo11s-fp32.onnx`（WASM フォールバック用）
     - `manifest.json`
   - `packages/model-assets/` にモデルに対応する `labels.json` と `versions.json` を配置します。
   - ※自身で学習・エクスポートする場合は `ml/train_and_export.py` を実行することで上記ファイル一式が自動生成されます。
2. **環境変数の設定**
   - `apps/web/.env.local`（本番ビルド時は `apps/web/.env.production`）に以下を設定します：
     ```bash
     VITE_DETECTOR_MODE=onnx
     ```
3. **開発サーバー起動**
   ```bash
   pnpm dev
   ```

### テスト・型チェック・ビルド

```bash
# 全パッケージの型チェック
pnpm typecheck

# 全パッケージの単体テスト（Vitest）
pnpm test

# 全パッケージの本番ビルド
pnpm build

# 本番ビルドのローカルプレビュー（PWA / Service Worker 動作確認）
pnpm --filter @mahjong/web preview
```

---

## ディレクトリ構成

```text
mahjong-app/
├── apps/
│   ├── web/                          # [Phase 1] Vite + React + Tailwind CSS (PWA)
│   │   ├── public/
│   │   │   ├── icons/                # PWA アプリアイコン (SVG / PNG)
│   │   │   └── models/               # ONNX モデル (FP16 / FP32) と manifest.json
│   │   └── src/
│   │       ├── adapters/             # ONNX Web / Worker / 前処理 / Cache API / カメラ / localStorage
│   │       ├── components/           # SVG 麻雀牌・牌ピッカー・ルール設定モーダル・ヘルプチップ
│   │       ├── features/             # 4 ステップ画面 (Capture / HandReview / RoundContext / ScoreResult)
│   │       ├── types/                # UI 固有型定義
│   │       ├── utils/                # ユーティリティ
│   │       └── __tests__/            # Web アプリ単体・フローテスト
│   └── mobile/                       # [Phase 2] Expo 移行用ディレクトリ (.gitkeep)
├── packages/
│   ├── mahjong-core/                 # [Pure TS] 四麻・三麻 点数計算 / 役判定 / 符計算 / ドラ算出
│   ├── vision-core/                  # [Pure TS] YOLO パーサー・NMS / 2D PCA レイアウト解析 / 安定化
│   └── model-assets/                 # 38 クラス labels.json・モデル仕様 versions.json
├── ml/
│   ├── requirements.txt              # モデル学習用 Python 依存パッケージ
│   └── train_and_export.py           # データセット取得・学習・ONNX (FP32/FP16) 出力スクリプト
├── docs/
│   ├── images/                       # README 掲載用スクリーンショット画像
│   └── SPEC.md                       # 仕様書 (v1.1) および各種開発ドキュメント
├── package.json
├── pnpm-workspace.yaml
├── tsconfig.base.json
└── turbo.json
```

---

## モデルについて

現在の搭載モデル仕様（`packages/model-assets/versions.json` 実データに基づく）は以下のとおりです。

| 項目 | 値 |
| :--- | :--- |
| **モデルバージョン** | `v1.1.0` |
| **アーキテクチャ** | `YOLO11s`（`yolo11s`, ONNX Opset 17） |
| **検出クラス数** | `38` クラス（数牌 27 種 + 赤ドラ 3 種 `0m`/`0p`/`0s` + 字牌 7 種 `1z`〜`7z` + 背面牌 `back`） |
| **入力解像度・前処理** | `768 × 768`（RGB, NCHW, `0.0〜1.0` 正規化, レターボックス パディング RGB `[114, 114, 114]`） |
| **後処理** | グラフ内 NMS 無効（生テンソル `[1, 42, 12096]` を `packages/vision-core` の Pure TS NMS で処理） |
| **既定しきい値** | Confidence `0.35` / IoU `0.45` |
| **モデルファイル（FP16）** | `mahjong-yolo11s-fp16.onnx`（約 18.1 MB / 19,014,227 bytes） |
| **モデルファイル（FP32）** | `mahjong-yolo11s-fp32.onnx`（約 36.2 MB / 37,941,861 bytes） |

### 評価スコア（`versions.json` `metrics`）

| データ分割 | Precision | Recall | mAP@50 | mAP@50-95 |
| :--- | :---: | :---: | :---: | :---: |
| **Validation (`val`)** | `0.9981` | `0.9909` | `0.9941` | `0.9195` |
| **Test (`test`)** | `0.9945` | `0.9937` | `0.9945` | `0.9206` |

### 推論バックエンド自動切替（WebGPU / WASM）

`apps/web/src/adapters/onnxWebDetector.ts` にて端末の WebGPU 対応状況を自動判定し、最適な実行バックエンドとモデルバリアントを選択します。

1. **WebGPU 対応環境**: `webgpu` バックエンド + 軽量な **FP16 モデル**（`mahjong-yolo11s-fp16.onnx`）を優先使用します。
2. **WebGPU 非対応環境（または初期化失敗時）**: `wasm` バックエンド + **FP32 モデル**（`mahjong-yolo11s-fp32.onnx`）へ自動フォールバックします。

---

## クレジット・免責事項・ライセンス

### ライセンス（AGPL-3.0）

本リポジトリのソースコードおよび Ultralytics YOLO11 をベースに学習したモデル（`.onnx`）は、**[GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE)** の下で公開しています。

### データセット帰属表記（CC BY 4.0）

本アプリの麻雀牌認識モデルおよびクラス定義は、以下の公開データセットを利用して学習しています。

- **データセット名**: `majmaster/master-oez61`（Version 7）
- **配布元 URL**: https://universe.roboflow.com/majmaster/master-oez61
- **ライセンス**: [CC BY 4.0（Creative Commons Attribution 4.0 International）](https://creativecommons.org/licenses/by/4.0/)

### 免責事項

本アプリによる牌認識および点数計算の結果は、一般的な日本麻雀（リーチ麻雀）ルールに基づく参考値です。実際の対局においては、同卓者や雀荘・大会などで定められたローカルルールおよび取り決めを優先してください。また、本アプリの利用によって生じた損害について作者は一切の責任を負いません。
