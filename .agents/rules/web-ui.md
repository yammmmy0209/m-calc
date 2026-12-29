---
trigger: glob
globs: "apps/web/**"
---

# Webアプリ実装ルール

- カメラ取得、Canvas 処理、`onnxruntime-web`、`localStorage` 等のブラウザ固有処理はすべて `apps/web/src/adapters/` に閉じ込め、UI コンポーネントから直接呼び出さないこと。
- 麻雀初心者向けの UI とし、専門用語（門前・副露・連風牌など）には平易な補足文言を添えること。
- iOS Safari のメモリ制限対策として、入力画像は長辺 1280px 以下へダウンサンプリングし、`ort.Tensor`・`ImageBitmap`・一時 Canvas は処理後に必ず解放すること。