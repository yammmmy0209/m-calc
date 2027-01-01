/**
 * モーダル・ポップオーバー向けのブラウザ DOM 操作を adapters 層に隔離するユーティリティ
 * （フォーカストラップ・フォーカス復元・Escape キー閉じ・背面スクロールロック）
 */

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.offsetParent !== null || el.getClientRects().length > 0,
  );
}

/**
 * モーダル / ボトムシート表示中のアクセシビリティ制御をバインドし、解除関数を返す
 */
export function attachModalAccessibility(
  container: HTMLElement,
  onClose: () => void,
): () => void {
  if (typeof document === 'undefined') {
    return () => {};
  }

  const previouslyFocused =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;

  // 背面スクロールをロック
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  // ダイアログ内の先頭フォーカス可能要素（またはダイアログ自身）へ初期フォーカス
  const initialFocusables = getFocusableElements(container);
  const initialTarget = initialFocusables[0] ?? container;
  initialTarget.focus({ preventScroll: true });

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }

    if (event.key === 'Tab') {
      const focusables = getFocusableElements(container);
      if (focusables.length === 0) {
        event.preventDefault();
        container.focus({ preventScroll: true });
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || !container.contains(active)) {
          event.preventDefault();
          last?.focus();
        }
      } else if (active === last || !container.contains(active)) {
        event.preventDefault();
        first?.focus();
      }
    }
  };

  document.addEventListener('keydown', handleKeyDown, true);

  return () => {
    document.removeEventListener('keydown', handleKeyDown, true);
    document.body.style.overflow = prevOverflow;
    if (previouslyFocused !== null && previouslyFocused.isConnected) {
      previouslyFocused.focus({ preventScroll: true });
    }
  };
}

/**
 * ポップオーバーの外側クリックおよび Escape キーで閉じるリスナーをバインドする
 */
export function attachDismissibleLayer(
  container: HTMLElement,
  onDismiss: () => void,
): () => void {
  if (typeof document === 'undefined') {
    return () => {};
  }

  const handlePointerDown = (event: PointerEvent) => {
    const target = event.target;
    if (target instanceof Node && !container.contains(target)) {
      onDismiss();
    }
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onDismiss();
    }
  };

  document.addEventListener('pointerdown', handlePointerDown);
  document.addEventListener('keydown', handleKeyDown);

  return () => {
    document.removeEventListener('pointerdown', handlePointerDown);
    document.removeEventListener('keydown', handleKeyDown);
  };
}
