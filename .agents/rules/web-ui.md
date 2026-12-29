---
trigger: glob
globs: "apps/web/**"
---

# Webアプリ実装ルール

- カメラ取得、Canvas 処理、`onnxruntime-web`、`localStorage` 等のブラウザ固有処理はすべて `apps/web/src/adapters/` に閉じ込め、UI コンポーネントから直接呼び出さないこと。
- 麻雀初心者向けの UI とし、専門用語（門前・副露・連風牌・本場など）には平易な補足文言や`?`ミニ解説を添えること。
- iOS Safari/WKWebView のメモリ制限対策として、撮影・選択画像は即時長辺 1280px 以下へダウンサンプリングし、使用済みの`ort.Tensor`・`ImageBitmap`・一時 `Canvas`は`finally`ブロックで必ず解放（dispose() / close()）すること。


- サーバー実行（SSR / API Routes）に依存しない完全クライアント静的構成を維持すること。