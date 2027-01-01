import { getTileName, isRedTile, type TileCode } from '@mahjong/mahjong-core';
import type { ModelLabel } from '@mahjong/model-assets';

export type TileVisualSize = 'xs' | 'sm' | 'md' | 'lg';

export interface MahjongTileProps {
  /** 表示する牌（TileCode または背面牌 'back'） */
  readonly tile: ModelLabel;
  readonly size?: TileVisualSize;
  /** 横倒し表示（鳴き牌用） */
  readonly rotated?: boolean;
  /** あがり牌の強調スタイル */
  readonly isWinTile?: boolean;
  /** 低信頼度の赤枠＋? バッジ */
  readonly isLowConfidence?: boolean;
  /** あがり牌不明の黄枠ハイライト */
  readonly isUncertainWin?: boolean;
  /** 選択中リング */
  readonly selected?: boolean;
  /** クリック可能にする場合のハンドラ */
  readonly onClick?: () => void;
  /** 無効状態（三麻時の 2m〜8m など） */
  readonly disabled?: boolean;
  /** 牌の下に小さい読みラベルを表示 */
  readonly showCaption?: boolean;
  /** 親コンテナ幅に合わせて伸縮するモード（横1列手牌表示用） */
  readonly fluid?: boolean;
  readonly ariaLabel?: string;
}

const SIZE_MAP: Readonly<Record<TileVisualSize, { w: number; h: number }>> = {
  xs: { w: 30, h: 42 },
  sm: { w: 38, h: 52 },
  md: { w: 44, h: 60 },
  lg: { w: 52, h: 70 },
};

const KANJI_NUM: Readonly<Record<number, string>> = {
  1: '一',
  2: '二',
  3: '三',
  4: '四',
  5: '五',
  6: '六',
  7: '七',
  8: '八',
  9: '九',
};

const HONOR_TEXT: Readonly<Record<string, { char: string; color: string }>> = {
  '1z': { char: '東', color: '#0f172a' },
  '2z': { char: '南', color: '#0f172a' },
  '3z': { char: '西', color: '#0f172a' },
  '4z': { char: '北', color: '#0f172a' },
  '5z': { char: '白', color: '#475569' },
  '6z': { char: '發', color: '#15803d' },
  '7z': { char: '中', color: '#dc2626' },
};

/** 筒子の丸ドット座標（viewBox 0 0 60 84 の内側領域） */
function renderPinCircles(num: number, isRed: boolean) {
  const red = '#dc2626';
  const blue = '#1d4ed8';
  const green = '#15803d';
  const c = (color: string) => (isRed ? red : color);

  const dot = (cx: number, cy: number, r: number, color: string, key: string) => (
    <g key={key}>
      <circle cx={cx} cy={cy} r={r} fill={color} />
      <circle cx={cx} cy={cy} r={r * 0.45} fill="none" stroke="#fffdf7" strokeWidth="1.6" />
      <circle cx={cx} cy={cy} r={r * 0.16} fill="#fffdf7" />
    </g>
  );

  switch (num) {
    case 1:
      return (
        <g>
          <circle cx="30" cy="43" r="17" fill={c(red)} />
          <circle cx="30" cy="43" r="12" fill="none" stroke="#fffdf7" strokeWidth="2" strokeDasharray="4 2.5" />
          <circle cx="30" cy="43" r="6" fill={c(green)} stroke="#fffdf7" strokeWidth="1.5" />
        </g>
      );
    case 2:
      return (
        <g>
          {dot(30, 27, 9.5, c(blue), 'p2-1')}
          {dot(30, 57, 9.5, c(green), 'p2-2')}
        </g>
      );
    case 3:
      return (
        <g>
          {dot(19, 23, 8, c(blue), 'p3-1')}
          {dot(30, 42, 8, c(red), 'p3-2')}
          {dot(41, 61, 8, c(green), 'p3-3')}
        </g>
      );
    case 4:
      return (
        <g>
          {dot(20, 27, 8, c(blue), 'p4-1')}
          {dot(40, 27, 8, c(green), 'p4-2')}
          {dot(20, 57, 8, c(green), 'p4-3')}
          {dot(40, 57, 8, c(blue), 'p4-4')}
        </g>
      );
    case 5:
      return (
        <g>
          {dot(19, 24, 7.2, c(blue), 'p5-1')}
          {dot(41, 24, 7.2, c(green), 'p5-2')}
          {dot(30, 42, 7.5, red, 'p5-3')}
          {dot(19, 60, 7.2, c(green), 'p5-4')}
          {dot(41, 60, 7.2, c(blue), 'p5-5')}
        </g>
      );
    case 6:
      return (
        <g>
          {dot(20, 22, 6.8, c(green), 'p6-1')}
          {dot(40, 22, 6.8, c(green), 'p6-2')}
          {dot(20, 44, 6.8, c(red), 'p6-3')}
          {dot(40, 44, 6.8, c(red), 'p6-4')}
          {dot(20, 62, 6.8, c(red), 'p6-5')}
          {dot(40, 62, 6.8, c(red), 'p6-6')}
        </g>
      );
    case 7:
      return (
        <g>
          {dot(17, 20, 6, c(green), 'p7-1')}
          {dot(30, 26, 6, c(green), 'p7-2')}
          {dot(43, 32, 6, c(green), 'p7-3')}
          {dot(20, 49, 6.4, c(red), 'p7-4')}
          {dot(40, 49, 6.4, c(red), 'p7-5')}
          {dot(20, 64, 6.4, c(red), 'p7-6')}
          {dot(40, 64, 6.4, c(red), 'p7-7')}
        </g>
      );
    case 8:
      return (
        <g>
          {dot(20, 19, 6, c(blue), 'p8-1')}
          {dot(40, 19, 6, c(blue), 'p8-2')}
          {dot(20, 34, 6, c(blue), 'p8-3')}
          {dot(40, 34, 6, c(blue), 'p8-4')}
          {dot(20, 50, 6, c(blue), 'p8-5')}
          {dot(40, 50, 6, c(blue), 'p8-6')}
          {dot(20, 65, 6, c(blue), 'p8-7')}
          {dot(40, 65, 6, c(blue), 'p8-8')}
        </g>
      );
    default:
      return (
        <g>
          {[21, 42, 63].map((cy, row) =>
            [17, 30, 43].map((cx, col) =>
              dot(
                cx,
                cy,
                5.6,
                row === 0 ? c(blue) : row === 1 ? c(red) : c(green),
                `p9-${row}-${col}`,
              ),
            ),
          )}
        </g>
      );
  }
}

/** 索子の竹スティック描画 */
function renderSouSticks(num: number, isRed: boolean) {
  const red = '#dc2626';
  const green = '#15803d';
  const blue = '#1d4ed8';
  const c = (color: string) => (isRed ? red : color);

  const stick = (x: number, y: number, h: number, color: string, key: string) => (
    <g key={key}>
      <rect x={x - 3.2} y={y} width="6.4" height={h} rx="3" fill={color} />
      <line x1={x - 2} y1={y + h / 2} x2={x + 2} y2={y + h / 2} stroke="#fffdf7" strokeWidth="1.6" />
    </g>
  );

  const diagStick = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    key: string,
  ) => {
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    // 竹の節（棒と垂直方向の短い白線）
    const nx = (-dy / len) * 2.1;
    const ny = (dx / len) * 2.1;
    return (
      <g key={key}>
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={color}
          strokeWidth="5.8"
          strokeLinecap="round"
        />
        <line
          x1={mx - nx}
          y1={my - ny}
          x2={mx + nx}
          y2={my + ny}
          stroke="#fffdf7"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </g>
    );
  };

  if (num === 1) {
    // 1索：鳥モチーフ風の象徴アイコン
    return (
      <g>
        <circle cx="30" cy="30" r="9" fill={c(green)} />
        <path d="M18 46 Q30 34 42 46 Q38 64 30 68 Q22 64 18 46 Z" fill={c(green)} />
        <circle cx="30" cy="29" r="3" fill="#fffdf7" />
        <path d="M27 20 L30 14 L33 20 Z" fill={red} />
        <path d="M23 50 L30 62 L37 50" fill="none" stroke="#fffdf7" strokeWidth="2.2" strokeLinecap="round" />
      </g>
    );
  }

  switch (num) {
    case 2:
      return (
        <g>
          {stick(30, 17, 21, c(green), 's2-1')}
          {stick(30, 46, 21, c(green), 's2-2')}
        </g>
      );
    case 3:
      return (
        <g>
          {stick(30, 17, 21, c(green), 's3-1')}
          {stick(20, 46, 21, c(green), 's3-2')}
          {stick(40, 46, 21, c(green), 's3-3')}
        </g>
      );
    case 4:
      return (
        <g>
          {stick(20, 17, 21, c(green), 's4-1')}
          {stick(40, 17, 21, c(green), 's4-2')}
          {stick(20, 46, 21, c(green), 's4-3')}
          {stick(40, 46, 21, c(green), 's4-4')}
        </g>
      );
    case 5:
      return (
        <g>
          {stick(18, 17, 21, c(green), 's5-1')}
          {stick(42, 17, 21, c(green), 's5-2')}
          {stick(30, 31, 22, red, 's5-3')}
          {stick(18, 46, 21, c(green), 's5-4')}
          {stick(42, 46, 21, c(green), 's5-5')}
        </g>
      );
    case 6:
      return (
        <g>
          {[18, 30, 42].map((x, idx) => stick(x, 17, 21, c(green), `s6-t-${idx}`))}
          {[18, 30, 42].map((x, idx) => stick(x, 46, 21, c(green), `s6-b-${idx}`))}
        </g>
      );
    case 7:
      return (
        <g>
          {stick(30, 13, 16, red, 's7-top')}
          {[18, 30, 42].map((x, idx) => stick(x, 33, 16, c(green), `s7-m-${idx}`))}
          {[18, 30, 42].map((x, idx) => stick(x, 53, 16, c(green), `s7-b-${idx}`))}
        </g>
      );
    case 8:
      // 8索：実牌と同じ上段「M」・下段「W」シルエット（6索と明確に区別できる8本構成）
      return (
        <g>
          {/* 上段 M（左右の縦棒2本＋中央へ下る斜め棒2本） */}
          {stick(15, 13, 24, c(green), 's8-tl')}
          {stick(45, 13, 24, c(green), 's8-tr')}
          {diagStick(16.5, 16, 30, 34, c(green), 's8-ml')}
          {diagStick(43.5, 16, 30, 34, c(green), 's8-mr')}
          {/* 下段 W（左右の縦棒2本＋中央へ上がる斜め棒2本） */}
          {stick(15, 45, 24, c(green), 's8-bl')}
          {stick(45, 45, 24, c(green), 's8-br')}
          {diagStick(16.5, 66, 30, 48, c(green), 's8-wl')}
          {diagStick(43.5, 66, 30, 48, c(green), 's8-wr')}
        </g>
      );
    default:
      return (
        <g>
          {[16, 35, 54].map((y, row) =>
            [18, 30, 42].map((x, col) =>
              stick(x, y, 15, col === 1 ? red : row === 0 ? c(blue) : c(green), `s9-${row}-${col}`),
            ),
          )}
        </g>
      );
  }
}

function renderTileFace(tile: ModelLabel) {
  if (tile === 'back') {
    return (
      <g>
        <rect x="4" y="4" width="52" height="76" rx="7" fill="#d97706" />
        <rect
          x="10"
          y="10"
          width="40"
          height="64"
          rx="4"
          fill="#f59e0b"
          stroke="#fef3c7"
          strokeWidth="2"
        />
        <text
          x="30"
          y="48"
          textAnchor="middle"
          fontSize="16"
          fontWeight="800"
          fill="#fffbeb"
        >
          裏
        </text>
      </g>
    );
  }

  const red = isRedTile(tile as TileCode);
  const suit = tile.charAt(1);
  const rawNum = Number(tile.charAt(0));
  const num = rawNum === 0 ? 5 : rawNum;

  if (suit === 'm') {
    const numColor = red ? '#dc2626' : '#0f172a';
    return (
      <g>
        <text
          x="30"
          y="36"
          textAnchor="middle"
          fontSize="26"
          fontWeight="800"
          fill={numColor}
        >
          {KANJI_NUM[num] ?? num}
        </text>
        <text
          x="30"
          y="67"
          textAnchor="middle"
          fontSize="24"
          fontWeight="900"
          fill="#dc2626"
        >
          萬
        </text>
        {red && <circle cx="48" cy="16" r="4" fill="#dc2626" />}
      </g>
    );
  }

  if (suit === 'p') {
    return (
      <g>
        {renderPinCircles(num, red)}
        {red && <circle cx="49" cy="14" r="3.5" fill="#dc2626" />}
      </g>
    );
  }

  if (suit === 's') {
    return (
      <g>
        {renderSouSticks(num, red)}
        {red && <circle cx="49" cy="14" r="3.5" fill="#dc2626" />}
      </g>
    );
  }

  // 字牌
  if (tile === '5z') {
    // 白：上品な青灰二重枠
    return (
      <g>
        <rect
          x="13"
          y="15"
          width="34"
          height="54"
          rx="5"
          fill="none"
          stroke="#475569"
          strokeWidth="3"
        />
        <rect
          x="18"
          y="20"
          width="24"
          height="44"
          rx="3"
          fill="none"
          stroke="#94a3b8"
          strokeWidth="1.5"
        />
      </g>
    );
  }

  const info = HONOR_TEXT[tile] ?? { char: '?', color: '#0f172a' };
  return (
    <text
      x="30"
      y="54"
      textAnchor="middle"
      fontSize="34"
      fontWeight="900"
      fill={info.color}
    >
      {info.char}
    </text>
  );
}

/**
 * 外部画像に依存しない高視認性の自前 SVG 麻雀牌コンポーネント
 */
export function MahjongTile({
  tile,
  size = 'md',
  rotated = false,
  isWinTile = false,
  isLowConfidence = false,
  isUncertainWin = false,
  selected = false,
  onClick,
  disabled = false,
  showCaption = false,
  fluid = false,
  ariaLabel,
}: MahjongTileProps) {
  const dims = SIZE_MAP[size];
  const displayWidth = rotated ? dims.h : dims.w;
  const displayHeight = rotated ? dims.w : dims.h;
  const labelText =
    tile === 'back' ? '裏向き牌' : getTileName(tile as TileCode);

  const frameClass = isLowConfidence
    ? 'ring-2 ring-red-600 ring-offset-1 ring-offset-white'
    : isUncertainWin
      ? 'ring-2 ring-amber-500 ring-offset-1 ring-offset-white'
      : isWinTile
        ? 'ring-2 ring-amber-500 ring-offset-1 ring-offset-white'
        : selected
          ? 'ring-2 ring-emerald-800 ring-offset-1 ring-offset-white'
          : '';

  const svgContent = (
    <svg
      width={fluid ? undefined : displayWidth}
      height={fluid ? undefined : displayHeight}
      viewBox={rotated ? '0 0 84 60' : '0 0 60 84'}
      className={
        fluid
          ? 'block h-auto w-full select-none drop-shadow-[0_1px_1px_rgba(28,25,23,0.16)]'
          : 'block select-none drop-shadow-[0_1px_1px_rgba(28,25,23,0.16)]'
      }
      aria-hidden="true"
    >
      <g transform={rotated ? 'translate(84 0) rotate(90)' : undefined}>
        {/* 牌の立体的な背面フチ（雀卓グリーン） */}
        <rect x="1" y="2" width="58" height="81" rx="9" fill="#166534" />
        {/* 象牙色の牌面 */}
        <rect
          x="1"
          y="1"
          width="58"
          height="78"
          rx="8"
          fill="#fafaf7"
          stroke={isLowConfidence ? '#dc2626' : isWinTile ? '#d97706' : '#d6d3d1'}
          strokeWidth={isLowConfidence || isWinTile ? '2.5' : '1.5'}
        />
        {renderTileFace(tile)}
      </g>
    </svg>
  );

  const inner = (
    <span className={`relative inline-flex flex-col items-center ${fluid ? 'w-full' : ''}`}>
      <span className={`relative inline-block rounded-lg ${fluid ? 'w-full' : ''} ${frameClass}`}>
        {svgContent}
        {isLowConfidence && (
          <span
            aria-hidden="true"
            className={`absolute flex items-center justify-center rounded-full bg-red-600 font-bold text-white shadow-xs ${
              fluid
                ? '-top-1 -right-1 size-4 text-[10px]'
                : '-top-1.5 -right-1.5 size-5 text-[11px]'
            }`}
          >
            ?
          </span>
        )}
      </span>
      {showCaption && (
        <span className="mt-0.5 text-[10px] leading-tight font-medium text-stone-600">
          {labelText}
        </span>
      )}
    </span>
  );

  if (onClick !== undefined) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={ariaLabel ?? labelText}
        className={`inline-flex items-center justify-center rounded-lg transition-transform duration-150 active:scale-95 ${
          fluid ? 'w-full p-0' : 'p-0.5'
        } ${
          disabled
            ? 'cursor-not-allowed opacity-35 grayscale'
            : 'cursor-pointer hover:-translate-y-0.5'
        }`}
      >
        {inner}
      </button>
    );
  }

  return (
    <span
      role="img"
      aria-label={ariaLabel ?? labelText}
      className={`inline-flex items-center justify-center ${fluid ? 'w-full' : ''} ${
        disabled ? 'opacity-35 grayscale' : ''
      }`}
    >
      {inner}
    </span>
  );
}
