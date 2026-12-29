import type { CapturedImage } from './detectorTypes.js';

/** iOS Safari メモリ対策用の最大長辺ピクセル数（SPEC v1.1 §5.4 準拠） */
export const MAX_IMAGE_LONG_EDGE = 1280;

function computeResizedSize(
  width: number,
  height: number,
  maxEdge: number,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: maxEdge, height: Math.round((maxEdge * 9) / 16) };
  }
  const longEdge = Math.max(width, height);
  if (longEdge <= maxEdge) {
    return { width, height };
  }
  const scale = maxEdge / longEdge;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function disposeCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * アルバム選択ファイル（File / Blob）を長辺 1280px 以下にダウンサンプリングして返す。
 * 使用済みの ImageBitmap と一時 Canvas は finally で必ず解放する。
 */
export async function loadResizedAlbumImage(
  file: File,
  maxEdge = MAX_IMAGE_LONG_EDGE,
): Promise<CapturedImage> {
  const canvas = document.createElement('canvas');
  let bitmap: ImageBitmap | null = null;

  try {
    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
      const target = computeResizedSize(bitmap.width, bitmap.height, maxEdge);
      canvas.width = target.width;
      canvas.height = target.height;
      const ctx = canvas.getContext('2d');
      if (ctx === null) {
        throw new Error('画像の描画コンテキストを取得できませんでした。');
      }
      ctx.drawImage(bitmap, 0, 0, target.width, target.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      return {
        dataUrl,
        width: target.width,
        height: target.height,
        aspectRatio: target.width / target.height,
        source: 'album',
      };
    }

    // createImageBitmap 非対応環境向けフォールバック
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('画像の読み込みに失敗しました。'));
        el.src = objectUrl;
      });
      const target = computeResizedSize(img.naturalWidth, img.naturalHeight, maxEdge);
      canvas.width = target.width;
      canvas.height = target.height;
      const ctx = canvas.getContext('2d');
      if (ctx === null) {
        throw new Error('画像の描画コンテキストを取得できませんでした。');
      }
      ctx.drawImage(img, 0, 0, target.width, target.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      return {
        dataUrl,
        width: target.width,
        height: target.height,
        aspectRatio: target.width / target.height,
        source: 'album',
      };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } finally {
    if (bitmap !== null) {
      bitmap.close();
    }
    disposeCanvas(canvas);
  }
}

/** カメラストリームのハンドル */
export interface CameraSession {
  readonly stream: MediaStream;
  stop(): void;
}

/**
 * 背面カメラを優先して MediaStream を開始する
 */
export async function startCameraStream(): Promise<CameraSession> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== 'function'
  ) {
    throw new Error('このブラウザではカメラを利用できません。「アルバムから選ぶ」かモックをお試しください。');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    video: {
      facingMode: { ideal: 'environment' },
      width: { ideal: MAX_IMAGE_LONG_EDGE },
      height: { ideal: 720 },
    },
    audio: false,
  });

  return {
    stream,
    stop: () => {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    },
  };
}

/**
 * ライブ表示中の video 要素から静止画をキャプチャし、長辺 1280px 以下にリサイズする。
 * 一時 Canvas は finally ブロックで確実に解放する。
 */
export function captureFromVideoElement(
  video: HTMLVideoElement,
  maxEdge = MAX_IMAGE_LONG_EDGE,
): CapturedImage {
  const srcWidth = video.videoWidth || 1280;
  const srcHeight = video.videoHeight || 720;
  const target = computeResizedSize(srcWidth, srcHeight, maxEdge);

  const canvas = document.createElement('canvas');
  try {
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');
    if (ctx === null) {
      throw new Error('カメラ画像のキャプチャに失敗しました。');
    }
    ctx.drawImage(video, 0, 0, target.width, target.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    return {
      dataUrl,
      width: target.width,
      height: target.height,
      aspectRatio: target.width / target.height,
      source: 'camera',
    };
  } finally {
    disposeCanvas(canvas);
  }
}
