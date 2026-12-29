# M1 引き継ぎメモ（モノレポ基盤・model-assets・mahjong-core）

## 作成パッケージと主要エクスポート
- モノレポ基盤: `pnpm workspaces` (`pnpm@12.31.0`) + `Turborepo` (`v2.11.17`)、`apps/mobile/.gitkeep` 配置済み。
- `@mahjong/model-assets` (`packages/model-assets`)
  - アセット: `labels.json`（38クラス・`0b`→`back`）、`versions.json`（640x640 / 余白 `[114,114,114]` / CC BY 4.0）。
  - 型: `ModelLabel`, `LabelsConfig`, `PreprocessConfig`, `DatasetAttribution`, `ModelVariantMetadata`, `ModelVersionsConfig`。
  - 定数/関数: `NUM_CLASSES`, `MODEL_LABELS`, `DATASET_LABEL_ALIASES`, `LABELS_CONFIG`, `MODEL_VERSIONS`, `isModelLabel`, `normalizeDatasetLabel`, `getLabelByClassId`, `getClassIdByLabel`。
- `@mahjong/mahjong-core` (`packages/mahjong-core`, `lib: ["ES2022"]` のみ・DOM/React 参照なし)
  - 主要型: `TileCode`, `BaseTileCode`, `Meld`, `HandInput`, `RoundContext`, `RuleConfig`, `ScoreResult`, `ScoreCalculationOutcome`, `YakuDetail`, `FuDetail`, `DoraSummary`, `PaymentBreakdown`, `ValidationError`。
  - 定数: `DEFAULT_RULE_CONFIG`, `RULE_PRESETS`, `ALL_TILES`, `BASE_TILES`, `YAOCHUU_TILES`, `GREEN_TILES`。
  - 関数: `calculateScore`, `calculateDora`, `getDoraTileFromIndicator`, `validateScoreInput`, `decomposeHand`, `normalizeTile`, `tileToIndex`, `indexToTile`, `getTileName`, `isRedTile`, `isSanmaForbiddenTile` ほか牌判定群。

## テスト・検証結果
- `pnpm build`: 2/2 パス。
- `pnpm typecheck`: 2/2 パス（`strict` + `noUncheckedIndexedAccess`）。
- `pnpm test`: **全 33 件パス**（`model-assets`: 4件 / `mahjong-core`: 29件）。
- DOM・React 参照チェック: `packages/mahjong-core/src` 内で該当 0 件（CLEAN）。

## 自律判断した仕様詳細
- `package.json` に `packageManager: "pnpm@12.31.0"` を明記（Turborepo v2.11 要件）。
- `pnpm approve-builds esbuild -y` により pnpm v12 のビルドスクリプト制限を解消。
- `model-assets` は `labels.json`/`versions.json` をパッケージ直下に置き、`rootDir: "."`（出力 `dist/src/index.*`）でビルド。
- 三麻の北抜きドラ（`kitaCount`）は手牌・副露と合算して同種 5 枚超チェックと北ドラ表示時の重複カウントに含める。
- 三麻ツモ時の本場加算は `honbaPoints / 2`（300点時は各家150点、200点時は各家100点）、ツモ損なし折半は親 2.5 倍 / 子 1.5 倍（親ツモは子 3 倍オール）を `ceil100` で算出。
- 高点法は `baseWinPoints` 最大 → 同点時 `han` 最大 → 同点時 `fu` 最大。数値フォーマットは `Intl` 非依存の自前カンマ区切り関数で実装。
- 複合役満 OFF 時は成立役満のうち単体最大倍率（`doubleYakuman` ON なら 2 倍、OFF なら 1 倍）を上限として採用。
