# 麻雀カメラ点数計算アプリ

**「点数計算ができない麻雀初心者でも、カメラで手牌を撮って簡単な質問に答えるだけで、正確な点数と『なぜその点数になるのか』がわかる」** クライアント完結型 PWA アプリです。

撮影した手牌画像や点数計算はすべて端末内（ブラウザ内）のみで処理され、外部サーバーへ送信されません。

---

## 主な特徴

- **四人打ち（四麻）・三人打ち（三麻）両対応**：トップバーから 1 タップ切替。三麻の萬子 2〜8 除外、北抜きドラ、ツモ損あり/なし、ドラ表示牌折り返し（`1m → 9m`）に自動対応。
- **ブラウザ内 AI 認識（ONNX Runtime Web）＋ Web Worker**：WebGPU + FP16 優先、非対応環境では WASM + FP32 へ自動フォールバック。モデル未配置時はモックモード（`VITE_DETECTOR_MODE=mock`）や手動入力へ安全にフォールバック。
- **初心者向けステップ誘導 UI**：必須場況の明示選択ガード、ドラ表示牌タップによる実ドラ自動計算、4 種の認識警告リカバリー導線、申告フレーズと噛み砕いた役・符の内訳解説。
- **PWA オフライン対応**：Service Worker によるアプリシェルキャッシュ＋`versions.json` の `modelVersion` 連動バックグラウンドモデルキャッシュ。
- **詳細ローカルルール設定**：標準／フリー雀荘／Mリーグ風／三麻のワンタッププリセット＋全 11 項目の詳細カスタマイズ（`localStorage` 永続化・計算結果へ即時反映）。
- **Phase 2（Expo ネイティブ移行）互換設計**：`packages/mahjong-core`・`packages/vision-core` は Pure TypeScript（`lib: ["ES2022"]` のみ、DOM/React 非依存）。

---

## モノレポ構成

```text
mahjong-app/
├── apps/
│   ├── web/                      # [Phase 1] Vite + React + Tailwind CSS (PWA)
│   │   ├── public/
│   │   │   ├── icons/            # PWA アプリアイコン (SVG / PNG)
│   │   │   └── models/           # 学習済み ONNX モデル配置先 & manifest.json
│   │   └── src/
│   │       ├── adapters/         # ONNX Web / Worker / カメラ / Cache API / localStorage
│   │       ├── components/       # SVG 麻雀牌・牌ピッカー・ルール設定モーダル
│   │       └── features/         # 撮影・確認・場況入力・点数解説 4 ステップ UI
│   └── mobile/                   # [Phase 2] Expo 移行用プレースホルダ
├── packages/
│   ├── mahjong-core/             # [共有100%] 四麻/三麻 点数計算・ドラ自動算出 (Pure TS)
│   ├── vision-core/              # [共有100%] YOLO パーサー・NMS・HandLayoutAnalyzer (Pure TS)
│   └── model-assets/             # [共有] 38 クラス labels.json・versions.json
├── ml/                           # YOLO11n 学習・ONNX (FP32/FP16) 出力スクリプト
│   ├── requirements.txt
│   └── train_and_export.py
└── docs/                         # 仕様書 (SPEC.md v1.1)・引き継ぎ・自律実行レポート
```

---

## クイックスタート

```bash
# 依存パッケージのインストール
pnpm install

# 開発サーバー起動（既定は VITE_DETECTOR_MODE=mock）
pnpm dev

# 型チェック・単体テスト・本番ビルド
pnpm typecheck
pnpm test
pnpm build

# 本番ビルドのローカルプレビュー（PWA / Service Worker 動作確認）
pnpm --filter @mahjong/web preview
```

---

## 実 ONNX モデルを配置して本番認識を有効化する手順（3 ステップ）

1. **モデル学習・エクスポート（Python 環境）**
   ```bash
   pip install -r ml/requirements.txt
   export ROBOFLOW_API_KEY="YOUR_ROBOFLOW_API_KEY"
   python ml/train_and_export.py --epochs 80 --batch 32 --model-version 1.0.0
   ```
   これにより `apps/web/public/models/` へ `mahjong-yolo11n-fp16.onnx`・`mahjong-yolo11n-fp32.onnx`・`manifest.json` が出力され、`packages/model-assets/labels.json` と `versions.json` も自動更新されます。
2. **検出器モードを `onnx` へ切替**
   `apps/web/.env.production`（またはビルド時環境変数）に以下を設定します：
   ```bash
   VITE_DETECTOR_MODE=onnx
   ```
3. **ビルド＆公開**
   ```bash
   pnpm typecheck && pnpm test && pnpm build
   ```
   生成された `apps/web/dist/` を静的ホスティング（Cloudflare Pages / Vercel / GitHub Pages 等）へデプロイしてください。

---

## データセット・ライセンス帰属表記（CC BY 4.0）

本アプリの麻雀牌認識モデルおよびクラス定義（`packages/model-assets/versions.json` 由来）は、以下の公開データセットを利用しています。

- **データセット名**: `majmaster/master-oez61`（v7）
- **作者**: `majmaster`
- **配布元 URL**: https://universe.roboflow.com/majmaster/master-oez61
- **ライセンス**: [CC BY 4.0（Creative Commons Attribution 4.0 International）](https://creativecommons.org/licenses/by/4.0/)
