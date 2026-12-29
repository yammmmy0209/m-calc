---
trigger: glob
globs: "packages/**"
---

# 共有パッケージ制約（将来の Expo 移行対応）

- `packages/mahjong-core` および `packages/vision-core` の `tsconfig.json` は `"lib": ["ES2022"]` のみとし、`DOM` を含めないこと。
- `window`, `document`, `ImageData`, `HTMLCanvasElement`, `react`, `react-native` を一切 import・参照しないこと。
- 計算ロジック・YOLO後処理・レイアウト解析は副作用のない純粋関数として実装すること。
- 将来の VisionCamera Worklet 制約に備え、重いテンソル操作（YOLOパース＋NMS）と軽量なオブジェクト処理（HandLayoutAnalyzer / FrameStabilizer）を明確に関数分離すること。