#!/usr/bin/env python3
"""
麻雀牌物体検出モデル（YOLO11n）のファインチューニング・ONNX (FP32/FP16) エクスポート、
および packages/model-assets/{labels.json, versions.json} 自動生成スクリプト。

仕様準拠: docs/SPEC.md (v1.1 §5.2)
データセット: Roboflow Universe majmaster/master-oez61 (v7 / CC BY 4.0)
URL: https://universe.roboflow.com/majmaster/master-oez61

使用例:
  export ROBOFLOW_API_KEY="rf_xxxxxxxx"
  python ml/train_and_export.py --epochs 80 --batch 32 --model-version 1.0.0

既にダウンロード済みのデータセットを使う場合:
  python ml/train_and_export.py --dataset-dir ./ml/datasets/master-oez61-7 --epochs 80
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import sys
from pathlib import Path
from typing import Any

import onnx
import yaml
from onnxconverter_common import float16
from ultralytics import YOLO

# 仕様書 v1.1 §5.2 準拠の正規化ラベル（38 クラス）
EXPECTED_STANDARD_LABELS: list[str] = [
    "1m", "2m", "3m", "4m", "5m", "6m", "7m", "8m", "9m",
    "1p", "2p", "3p", "4p", "5p", "6p", "7p", "8p", "9p",
    "1s", "2s", "3s", "4s", "5s", "6s", "7s", "8s", "9s",
    "0m", "0p", "0s",
    "1z", "2z", "3z", "4z", "5z", "6z", "7z",
    "back",
]

DATASET_ALIASES: dict[str, str] = {
    "0b": "back",
}

ROBOFLOW_WORKSPACE = "majmaster"
ROBOFLOW_PROJECT = "master-oez61"
ROBOFLOW_VERSION = 7
ROBOFLOW_URL = "https://universe.roboflow.com/majmaster/master-oez61"
DATASET_LICENSE = "CC BY 4.0"
DATASET_LICENSE_URL = "https://creativecommons.org/licenses/by/4.0/"


def parse_args() -> argparse.Namespace:
    repo_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(
        description="Roboflow majmaster/master-oez61 (v7) から YOLO11n を学習し ONNX (FP32/FP16) を出力する"
    )
    parser.add_argument(
        "--dataset-dir",
        type=Path,
        default=None,
        help="既存データセットディレクトリ（data.yaml を含むパス）。未指定時は Roboflow から v7 を自動取得",
    )
    parser.add_argument(
        "--base-model",
        type=str,
        default="yolo11n.pt",
        help="ベースモデル名または重みパス（既定: yolo11n.pt）",
    )
    parser.add_argument(
        "--imgsz",
        type=int,
        default=640,
        help="学習・推論入力サイズ（既定: 640）",
    )
    parser.add_argument(
        "--epochs",
        type=int,
        default=80,
        help="学習エポック数（既定: 80）",
    )
    parser.add_argument(
        "--batch",
        type=int,
        default=32,
        help="バッチサイズ（既定: 32）",
    )
    parser.add_argument(
        "--device",
        type=str,
        default="",
        help="学習デバイス（例: '0', 'mps', 'cpu'。未指定時は自動判定）",
    )
    parser.add_argument(
        "--model-version",
        type=str,
        default="1.0.0",
        help="versions.json へ出力する modelVersion（PWA キャッシュキー連動、既定: 1.0.0）",
    )
    parser.add_argument(
        "--output-models-dir",
        type=Path,
        default=repo_root / "apps" / "web" / "public" / "models",
        help="ONNX 出力先ディレクトリ（既定: apps/web/public/models）",
    )
    parser.add_argument(
        "--assets-dir",
        type=Path,
        default=repo_root / "packages" / "model-assets",
        help="labels.json / versions.json 出力先ディレクトリ（既定: packages/model-assets）",
    )
    parser.add_argument(
        "--weights",
        type=Path,
        default=None,
        help="学習済み .pt 重みパス（指定時は学習をスキップして ONNX エクスポートとメタデータ生成のみ実施）",
    )
    return parser.parse_args()


def download_roboflow_dataset(target_parent: Path) -> Path:
    """Roboflow Universe から majmaster/master-oez61 (v7 / yolov11) を取得する。"""
    api_key = os.environ.get("ROBOFLOW_API_KEY")
    if not api_key:
        raise RuntimeError(
            "環境変数 ROBOFLOW_API_KEY が未設定です。"
            "Roboflow API キーを設定するか --dataset-dir でローカルデータセットを指定してください。"
        )

    from roboflow import Roboflow

    target_parent.mkdir(parents=True, exist_ok=True)
    rf = Roboflow(api_key=api_key)
    project = rf.workspace(ROBOFLOW_WORKSPACE).project(ROBOFLOW_PROJECT)
    version = project.version(ROBOFLOW_VERSION)
    dataset = version.download("yolov11", location=str(target_parent / f"{ROBOFLOW_PROJECT}-v{ROBOFLOW_VERSION}"))
    return Path(dataset.location)


def load_and_normalize_labels(data_yaml_path: Path) -> list[str]:
    """
    data.yaml のクラス定義を読み込み、0b -> back の正規化と
    1z〜7z（東南西北白發中）の並び確認メッセージを表示する。
    """
    with data_yaml_path.open("r", encoding="utf-8") as f:
        data_cfg: dict[str, Any] = yaml.safe_load(f)

    raw_names = data_cfg.get("names")
    if isinstance(raw_names, dict):
        ordered_raw = [str(raw_names[k]) for k in sorted(raw_names.keys(), key=int)]
    elif isinstance(raw_names, list):
        ordered_raw = [str(name) for name in raw_names]
    else:
        raise ValueError(f"data.yaml に有効な 'names' 定義が見つかりません: {data_yaml_path}")

    normalized = [DATASET_ALIASES.get(name.strip(), name.strip()) for name in ordered_raw]

    print(f"[INFO] data.yaml から {len(normalized)} クラスを読み込みました:")
    for idx, (raw, norm) in enumerate(zip(ordered_raw, normalized)):
        alias_note = f" (alias: {raw} -> {norm})" if raw != norm else ""
        print(f"  [{idx:02d}] {norm}{alias_note}")

    print("[CHECK] 学習前に字牌 1z〜7z（東南西北白發中）の対応が意図どおりか必ず目視確認してください。")

    missing = set(EXPECTED_STANDARD_LABELS) - set(normalized)
    if missing:
        print(f"[WARN] 標準 38 クラスのうち data.yaml に不足しているラベルがあります: {sorted(missing)}")

    return normalized


def resolve_model_arch(base_model: str) -> tuple[str, str]:
    """--base-model からファイル名用スラッグ（例: yolo11s）と表示名（例: YOLO11s）を導出する。"""
    raw_stem = Path(base_model).stem.strip()
    slug = raw_stem.lower() if raw_stem else "yolo11n"
    if slug.startswith("mahjong-"):
        slug = slug[len("mahjong-") :]
    display = f"YOLO{slug[4:]}" if slug.startswith("yolo") else (raw_stem or "YOLO11n")
    return slug, display


def train_yolo_model(
    data_yaml_path: Path,
    base_model: str,
    arch_slug: str,
    imgsz: int,
    epochs: int,
    batch: int,
    device: str,
    project_dir: Path,
) -> Path:
    """
    YOLO11 モデルをファインチューニングする。
    麻雀牌の鏡文字化を防ぐため左右反転 (fliplr=0.0)・上下反転 (flipud=0.0) を必ず無効化する。
    """
    model = YOLO(base_model)
    train_kwargs: dict[str, Any] = {
        "data": str(data_yaml_path),
        "imgsz": imgsz,
        "epochs": epochs,
        "batch": batch,
        "fliplr": 0.0,  # 仕様必須: 牌文字・図柄の鏡像反転を禁止
        "flipud": 0.0,  # 仕様必須: 上下反転を禁止
        "project": str(project_dir),
        "name": f"{arch_slug}-mahjong",
        "exist_ok": True,
    }
    if device:
        train_kwargs["device"] = device

    results = model.train(**train_kwargs)
    best_weights = Path(results.save_dir) / "weights" / "best.pt"
    if not best_weights.exists():
        raise FileNotFoundError(f"学習済みベスト重みが見つかりません: {best_weights}")
    return best_weights


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def inspect_onnx_io(onnx_path: Path) -> tuple[str, str]:
    """エクスポート済み ONNX グラフから実際の入出力テンソル名を抽出する。"""
    model = onnx.load(str(onnx_path))
    if not model.graph.input or not model.graph.output:
        raise ValueError(f"ONNX グラフに入出力テンソルが見つかりません: {onnx_path}")
    input_name = model.graph.input[0].name
    output_name = model.graph.output[0].name
    return input_name, output_name


def export_onnx_variants(
    weights_path: Path,
    arch_slug: str,
    imgsz: int,
    output_models_dir: Path,
) -> tuple[Path, Path, str, str]:
    """
    FP32 ONNX（nms=False）をエクスポートし、I/O 型を維持したまま重み・演算を FP16 化した
    WebGPU 向け ONNX バリアントも併せて生成する。
    """
    output_models_dir.mkdir(parents=True, exist_ok=True)
    fp32_dest = output_models_dir / f"mahjong-{arch_slug}-fp32.onnx"
    fp16_dest = output_models_dir / f"mahjong-{arch_slug}-fp16.onnx"

    model = YOLO(str(weights_path))
    exported_path = Path(
        model.export(
            format="onnx",
            imgsz=imgsz,
            half=False,
            nms=False,      # 仕様必須: グラフ内 NMS 無効（vision-core の Pure TS NMS を使用）
            simplify=True,
            opset=17,
            dynamic=False,
        )
    )
    shutil.copy2(exported_path, fp32_dest)

    # WebGPU 向け FP16 変換（I/O は float32 を維持して ORT Web との高い互換性を確保）
    fp32_model = onnx.load(str(fp32_dest))
    fp16_model = float16.convert_float_to_float16(
        fp32_model,
        keep_io_types=True,
    )
    onnx.save(fp16_model, str(fp16_dest))

    input_name, output_name = inspect_onnx_io(fp32_dest)
    print(f"[INFO] FP32 ONNX 出力完了: {fp32_dest} ({fp32_dest.stat().st_size:,} bytes)")
    print(f"[INFO] FP16 ONNX 出力完了: {fp16_dest} ({fp16_dest.stat().st_size:,} bytes)")
    print(f"[INFO] ONNX テンソル名: input='{input_name}', output='{output_name}'")
    return fp32_dest, fp16_dest, input_name, output_name


def write_model_assets(
    assets_dir: Path,
    labels: list[str],
    model_version: str,
    base_model_name: str,
    imgsz: int,
    input_tensor_name: str,
    output_tensor_name: str,
    fp16_path: Path,
    fp32_path: Path,
) -> None:
    """packages/model-assets/labels.json と versions.json を最新内容で自動生成する。"""
    assets_dir.mkdir(parents=True, exist_ok=True)

    labels_payload = {
        "version": "1.0.0",
        "numClasses": len(labels),
        "labels": labels,
        "datasetAliases": DATASET_ALIASES,
    }
    labels_json_path = assets_dir / "labels.json"
    labels_json_path.write_text(
        json.dumps(labels_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    versions_payload = {
        "schemaVersion": "1.0.0",
        "modelVersion": model_version,
        "baseModel": base_model_name,
        "preprocess": {
            "inputWidth": imgsz,
            "inputHeight": imgsz,
            "letterboxPaddingColor": [114, 114, 114],
            "normalizeRange": [0, 1],
            "nmsInGraph": False,
            "inputTensorName": input_tensor_name,
            "outputTensorName": output_tensor_name,
        },
        "variants": {
            "fp16": {
                "filename": fp16_path.name,
                "precision": "fp16",
                "recommendedBackend": "webgpu",
                "sizeBytes": fp16_path.stat().st_size,
                "sha256": sha256_file(fp16_path),
            },
            "fp32": {
                "filename": fp32_path.name,
                "precision": "fp32",
                "recommendedBackend": "wasm",
                "sizeBytes": fp32_path.stat().st_size,
                "sha256": sha256_file(fp32_path),
            },
        },
        "attribution": {
            "datasetName": f"{ROBOFLOW_WORKSPACE}/{ROBOFLOW_PROJECT}",
            "datasetVersion": f"v{ROBOFLOW_VERSION}",
            "author": ROBOFLOW_WORKSPACE,
            "url": ROBOFLOW_URL,
            "license": DATASET_LICENSE,
            "licenseUrl": DATASET_LICENSE_URL,
        },
    }
    versions_json_path = assets_dir / "versions.json"
    versions_json_path.write_text(
        json.dumps(versions_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    # Web PWA バックグラウンドキャッシュ用 manifest.json も同時更新する
    manifest_payload = {
        "modelVersion": model_version,
        "modelsReady": True,
        "files": [fp16_path.name, fp32_path.name],
    }
    manifest_path = fp32_path.parent / "manifest.json"
    manifest_path.write_text(
        json.dumps(manifest_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"[INFO] メタデータ自動生成完了: {labels_json_path}, {versions_json_path}, {manifest_path}")


def main() -> int:
    args = parse_args()
    ml_dir = Path(__file__).resolve().parent

    if args.dataset_dir is not None:
        dataset_dir = args.dataset_dir.resolve()
    else:
        dataset_dir = download_roboflow_dataset(ml_dir / "datasets")

    data_yaml_path = dataset_dir / "data.yaml"
    if not data_yaml_path.exists():
        print(f"[ERROR] data.yaml が見つかりません: {data_yaml_path}", file=sys.stderr)
        return 1

    labels = load_and_normalize_labels(data_yaml_path)
    arch_slug, base_model_name = resolve_model_arch(args.base_model)

    if args.weights is not None:
        weights_path = args.weights.resolve()
        if not weights_path.exists():
            print(f"[ERROR] 指定された重みファイルが見つかりません: {weights_path}", file=sys.stderr)
            return 1
        print(f"[INFO] 既存の学習済み重みを使用します: {weights_path}")
    else:
        weights_path = train_yolo_model(
            data_yaml_path=data_yaml_path,
            base_model=args.base_model,
            arch_slug=arch_slug,
            imgsz=args.imgsz,
            epochs=args.epochs,
            batch=args.batch,
            device=args.device,
            project_dir=ml_dir / "runs",
        )

    fp32_path, fp16_path, input_name, output_name = export_onnx_variants(
        weights_path=weights_path,
        arch_slug=arch_slug,
        imgsz=args.imgsz,
        output_models_dir=args.output_models_dir,
    )

    write_model_assets(
        assets_dir=args.assets_dir,
        labels=labels,
        model_version=args.model_version,
        base_model_name=base_model_name,
        imgsz=args.imgsz,
        input_tensor_name=input_name,
        output_tensor_name=output_name,
        fp16_path=fp16_path,
        fp32_path=fp32_path,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
