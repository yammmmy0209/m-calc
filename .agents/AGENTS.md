# 麻雀画像認識・点数計算アプリ 開発ルール

## 基本方針
- 回答・計画書・コードコメント・UI文言はすべて日本語で記述すること。
- すべての実装は `docs/SPEC.md`（v1.1）を正とする。仕様にない機能追加や独自変更を行わないこと。

## モノレポと依存方向の制約
- パッケージ管理は `pnpm workspaces` + `Turborepo` を使用する。
- 依存方向は `apps/*` → `packages/vision-core` → `packages/mahjong-core` の一方向のみ許可する。逆依存・循環依存は禁止。
- 推論アダプターと `packages/vision-core` の境界は、0.0〜1.0 の正規化座標（`NormalizedBox`）と `imageAspectRatio` に統一する。

## 検証・完了ルール
- コアロジックには必ず Vitest の単体テストを併設すること。
- 各タスクの完了前に `pnpm typecheck` と `pnpm test` を実行し、全件パスを確認すること。
- マイルストーン完了ごとに意味のある単位で git commit を行うこと。