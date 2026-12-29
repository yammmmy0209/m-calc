import { registerSW } from 'virtual:pwa-register';

/**
 * vite-plugin-pwa の Service Worker を登録する（ブラウザ固有処理を adapters に隔離）
 */
export function registerPwaServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  registerSW({
    immediate: true,
  });
}
