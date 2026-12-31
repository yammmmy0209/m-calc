/**
 * 画面遷移時にページ最上部へスクロールする（ブラウザ固有処理を adapters に隔離）
 */
export function scrollToPageTop(): void {
  if (typeof window === 'undefined') {
    return;
  }
  if (typeof window.scrollTo === 'function') {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }
  if (typeof document !== 'undefined') {
    if (document.documentElement !== null) {
      document.documentElement.scrollTop = 0;
    }
    if (document.body !== null) {
      document.body.scrollTop = 0;
    }
  }
}
