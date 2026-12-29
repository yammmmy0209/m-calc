import { useState } from 'react';

export interface HelpTipProps {
  readonly title: string;
  readonly description: string;
}

/**
 * 麻雀初心者向けの専門用語ミニ解説ポップオーバー（? アイコン）
 */
export function HelpTip({ title, description }: HelpTipProps) {
  const [open, setOpen] = useState(false);

  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`${title}の説明を見る`}
        aria-expanded={open}
        className="ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 bg-white text-xs font-bold text-slate-600 transition hover:border-emerald-500 hover:text-emerald-700"
      >
        ?
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={title}
          className="absolute top-6 left-1/2 z-40 w-60 -translate-x-1/2 rounded-xl border border-emerald-200 bg-white p-3 text-left text-xs leading-relaxed text-slate-700 shadow-lg"
        >
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="font-bold text-emerald-900">{title}</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-slate-500 hover:bg-slate-100"
            >
              閉じる
            </button>
          </div>
          <p>{description}</p>
        </div>
      )}
    </span>
  );
}
