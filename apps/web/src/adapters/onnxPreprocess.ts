import type { PreprocessConfig } from '@mahjong/model-assets';
import {
  computeLetterboxTransform,
  type LetterboxTransform,
} from '@mahjong/vision-core';
import type { CapturedImage } from './detectorTypes.js';

/** 前処理済みの推論入力データ */
export interface PreprocessedInput {
  readonly tensorData: Float32Array;
  readonly dims: readonly [1, 3, number, number];
  readonly transform: LetterboxTransform;
}

/**
 * レターボックス済みの RGBA ピクセル配列（H x W x 4）を
 * versions.json の normalizeRange に従い NCHW 形式 [1, 3, H, W] の Float32Array へ変換する
 */
export function preprocessRgbaToNchwFloat32(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  preprocess: PreprocessConfig,
): Float32Array {
  const [normMin, normMax] = preprocess.normalizeRange;
  const span = normMax - normMin;
  const planeSize = width * height;
  const output = new Float32Array(3 * planeSize);

  for (let i = 0; i < planeSize; i++) {
    const base = i * 4;
    const r = rgba[base] ?? 0;
    const g = rgba[base + 1] ?? 0;
    const b = rgba[base + 2] ?? 0;

    output[i] = normMin + (r / 255) * span;
    output[planeSize + i] = normMin + (g / 255) * span;
    output[2 * planeSize + i] = normMin + (b / 255) * span;
  }

  return output;
}

/**
 * 任意の RGBA バッファを versions.json の入力サイズ・余白色に従ってレターボックス化し、
 * NCHW Float32Array と逆変換用 LetterboxTransform を返す純粋処理（Node / テスト環境でも動作）
 */
export function letterboxRgbaBuffer(
  srcRgba: Uint8ClampedArray,
  srcWidth: number,
  srcHeight: number,
  preprocess: PreprocessConfig,
): PreprocessedInput {
  const { inputWidth, inputHeight, letterboxPaddingColor } = preprocess;
  const transform = computeLetterboxTransform(
    srcWidth,
    srcHeight,
    inputWidth,
    inputHeight,
  );
  const [padR, padG, padB] = letterboxPaddingColor;
  const dstRgba = new Uint8ClampedArray(inputWidth * inputHeight * 4);

  // まず全ピクセルを余白色で塗りつぶす
  for (let i = 0; i < inputWidth * inputHeight; i++) {
    const base = i * 4;
    dstRgba[base] = padR;
    dstRgba[base + 1] = padG;
    dstRgba[base + 2] = padB;
    dstRgba[base + 3] = 255;
  }

  const resizedW = Math.max(1, Math.round(srcWidth * transform.scale));
  const resizedH = Math.max(1, Math.round(srcHeight * transform.scale));
  const offsetX = Math.floor(transform.padX);
  const offsetY = Math.floor(transform.padY);

  for (let dy = 0; dy < resizedH; dy++) {
    const targetY = offsetY + dy;
    if (targetY < 0 || targetY >= inputHeight) {
      continue;
    }
    const sy = Math.min(srcHeight - 1, Math.floor(dy / transform.scale));
    for (let dx = 0; dx < resizedW; dx++) {
      const targetX = offsetX + dx;
      if (targetX < 0 || targetX >= inputWidth) {
        continue;
      }
      const sx = Math.min(srcWidth - 1, Math.floor(dx / transform.scale));
      const srcIdx = (sy * srcWidth + sx) * 4;
      const dstIdx = (targetY * inputWidth + targetX) * 4;
      dstRgba[dstIdx] = srcRgba[srcIdx] ?? padR;
      dstRgba[dstIdx + 1] = srcRgba[srcIdx + 1] ?? padG;
      dstRgba[dstIdx + 2] = srcRgba[srcIdx + 2] ?? padB;
      dstRgba[dstIdx + 3] = 255;
    }
  }

  const tensorData = preprocessRgbaToNchwFloat32(
    dstRgba,
    inputWidth,
    inputHeight,
    preprocess,
  );

  return {
    tensorData,
    dims: [1, 3, inputHeight, inputWidth],
    transform,
  };
}

function disposeTempCanvas(
  canvas: HTMLCanvasElement | OffscreenCanvas | null,
): void {
  if (canvas !== null) {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * CapturedImage をブラウザの Canvas / ImageBitmap でレターボックス前処理する。
 * iOS Safari メモリ対策として ImageBitmap と一時 Canvas は finally ブロックで確実に解放する。
 */
export async function preprocessCapturedImageForOnnx(
  image: CapturedImage,
  preprocess: PreprocessConfig,
): Promise<PreprocessedInput> {
  // テスト用 RGBA バッファが直接渡された場合は DOM 非依存パスを使用
  if (image.rgbaData !== undefined) {
    return letterboxRgbaBuffer(
      image.rgbaData,
      image.width,
      image.height,
      preprocess,
    );
  }

  const { inputWidth, inputHeight, letterboxPaddingColor } = preprocess;
  const [padR, padG, padB] = letterboxPaddingColor;
  const padFillStyle = `rgb(${padR}, ${padG}, ${padB})`;

  let bitmap: ImageBitmap | null = null;
  let canvas: HTMLCanvasElement | OffscreenCanvas | null = null;

  try {
    let sourceWidth = image.width;
    let sourceHeight = image.height;
    let drawSource: CanvasImageSource;

    if (
      typeof createImageBitmap === 'function' &&
      typeof fetch === 'function'
    ) {
      const response = await fetch(image.dataUrl);
      const blob = await response.blob();
      bitmap = await createImageBitmap(blob);
      sourceWidth = bitmap.width || image.width;
      sourceHeight = bitmap.height || image.height;
      drawSource = bitmap;
    } else if (typeof Image !== 'undefined') {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () =>
          reject(new Error('認識用画像のデコードに失敗しました。'));
        el.src = image.dataUrl;
      });
      sourceWidth = img.naturalWidth || image.width;
      sourceHeight = img.naturalHeight || image.height;
      drawSource = img;
    } else {
      throw new Error('この環境では画像デコードを利用できません。');
    }

    const transform = computeLetterboxTransform(
      sourceWidth,
      sourceHeight,
      inputWidth,
      inputHeight,
    );

    let ctx:
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null = null;

    if (typeof OffscreenCanvas !== 'undefined') {
      canvas = new OffscreenCanvas(inputWidth, inputHeight);
      ctx = canvas.getContext('2d', { willReadFrequently: true });
    } else if (typeof document !== 'undefined') {
      const htmlCanvas = document.createElement('canvas');
      htmlCanvas.width = inputWidth;
      htmlCanvas.height = inputHeight;
      canvas = htmlCanvas;
      ctx = htmlCanvas.getContext('2d', { willReadFrequently: true });
    }

    if (ctx === null) {
      throw new Error('推論前処理用の Canvas コンテキストを取得できませんでした。');
    }

    // versions.json 指定の余白色で背景を塗りつぶし、レターボックス描画する
    ctx.fillStyle = padFillStyle;
    ctx.fillRect(0, 0, inputWidth, inputHeight);
    ctx.drawImage(
      drawSource,
      transform.padX,
      transform.padY,
      sourceWidth * transform.scale,
      sourceHeight * transform.scale,
    );

    const imageData = ctx.getImageData(0, 0, inputWidth, inputHeight);
    const tensorData = preprocessRgbaToNchwFloat32(
      imageData.data,
      inputWidth,
      inputHeight,
      preprocess,
    );

    return {
      tensorData,
      dims: [1, 3, inputHeight, inputWidth],
      transform,
    };
  } finally {
    if (bitmap !== null) {
      bitmap.close();
    }
    disposeTempCanvas(canvas);
  }
}

/**
 * IEEE 754 半精度浮動小数点（Uint16Array）を Float32Array へ変換する
 * （FP16 出力テンソルを持つ ONNX モデル向けフォールバック）
 */
export function float16ToFloat32Array(source: Uint16Array): Float32Array {
  const result = new Float32Array(source.length);
  for (let i = 0; i < source.length; i++) {
    const h = source[i] ?? 0;
    const sign = (h & 0x8000) !== 0 ? -1 : 1;
    const exp = (h >> 10) & 0x1f;
    const frac = h & 0x03ff;

    if (exp === 0) {
      result[i] = sign * Math.pow(2, -14) * (frac / 1024);
    } else if (exp === 31) {
      result[i] = frac === 0 ? sign * Infinity : NaN;
    } else {
      result[i] = sign * Math.pow(2, exp - 15) * (1 + frac / 1024);
    }
  }
  return result;
}

/**
 * Float32Array を IEEE 754 半精度浮動小数点（Uint16Array）へ変換する
 * （FP16 入力テンソルを要求する ONNX モデル向け）
 */
export function float32ToFloat16Array(source: Float32Array): Uint16Array {
  const result = new Uint16Array(source.length);
  const f32View = new Float32Array(1);
  const u32View = new Uint32Array(f32View.buffer);

  for (let i = 0; i < source.length; i++) {
    f32View[0] = source[i] ?? 0;
    const x = u32View[0] ?? 0;
    const sign = (x >> 16) & 0x8000;
    const mantissa = x & 0x007fffff;
    const exp = ((x >> 23) & 0xff) - 127 + 15;

    if (exp <= 0) {
      result[i] = sign;
    } else if (exp >= 31) {
      result[i] = sign | 0x7c00;
    } else {
      result[i] = sign | (exp << 10) | (mantissa >> 13);
    }
  }
  return result;
}
