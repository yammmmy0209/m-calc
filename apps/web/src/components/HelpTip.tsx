import { useEffect, useId, useRef, useState } from 'react';
import { attachDismissibleLayer } from '../adapters/dialogAdapter.js';

export interface HelpTipProps {
  readonly title: string;
  readonly description: string;
}

/**
 * 麻雀初心者向けの専門用語ミニ解説（? アイコン）
 * 画面端でもはみ出さないよう中央配置の小ダイアログとして表示し、外側タップ・Escape で閉じる
 */
export function HelpTip({ title, description }: HelpTipProps) {
  const [open, setOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open || popoverRef.current === null) {
      return;
    }
    return attachDismissibleLayer(popoverRef.current, () => setOpen(false));
  }, [open]);

  return (
    <span className="inline-flex items-center">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`${title}の説明を見る`}
        aria-expanded={open}
        aria-controls={open ? titleId : undefined}
        className="ml-1.5 inline-flex size-5 items-center justify-center rounded-full border border-stone-300 bg-white text-[11px] font-semibold text-stone-600 transition-colors duration-150 hover:border-stone-500 hover:text-stone-900"
      >
        ?
      </button>
      {open && (
        <div className="fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 sm:bottom-24">
          <div
            ref={popoverRef}
            id={titleId}
            role="dialog"
            aria-label={title}
            className="w-full max-w-sm rounded-xl border border-stone-200 bg-white p-3.5 text-left shadow-lg"
          >
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-stone-900 text-balance">
                {title}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="解説を閉じる"
                className="inline-flex size-7 items-center justify-center rounded-lg text-stone-500 transition-colors duration-150 hover:bg-stone-100 hover:text-stone-900"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>
            <p className="text-xs leading-relaxed text-stone-600 text-pretty">
              {description}
            </p>
          </div>
        </div>
      )}
    </span>
  );
}
