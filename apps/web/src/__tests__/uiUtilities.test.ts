import { describe, expect, it, vi } from 'vitest';
import {
  attachDismissibleLayer,
  attachModalAccessibility,
} from '../adapters/dialogAdapter.js';
import { cn } from '../utils/cn.js';

describe('UI 共通ユーティリティ・アクセシビリティアダプター', () => {
  it('cn は truthy なクラスのみ空白区切りで結合する', () => {
    expect(cn('px-4', false, null, undefined, '', 'py-2', 'text-sm')).toBe(
      'px-4 py-2 text-sm',
    );
  });

  it('attachModalAccessibility は Escape で閉じ、解除時に body.overflow とトリガーのフォーカスを復元する', () => {
    const prevDocument = globalThis.document;
    const listeners = new Map<string, Set<(event: unknown) => void>>();

    const triggerFocus = vi.fn();
    const firstBtnFocus = vi.fn();
    const lastBtnFocus = vi.fn();
    const containerFocus = vi.fn();

    const triggerEl = {
      isConnected: true,
      focus: triggerFocus,
    };
    const firstBtn = {
      offsetParent: {},
      getClientRects: () => [{}],
      focus: firstBtnFocus,
    };
    const lastBtn = {
      offsetParent: {},
      getClientRects: () => [{}],
      focus: lastBtnFocus,
    };

    const container = {
      querySelectorAll: () => [firstBtn, lastBtn],
      contains: (node: unknown) => node === firstBtn || node === lastBtn,
      focus: containerFocus,
    } as unknown as HTMLElement;

    const fakeDoc = {
      activeElement: triggerEl,
      body: { style: { overflow: 'auto' } },
      addEventListener: (type: string, cb: (event: unknown) => void) => {
        if (!listeners.has(type)) {
          listeners.set(type, new Set());
        }
        listeners.get(type)!.add(cb);
      },
      removeEventListener: (type: string, cb: (event: unknown) => void) => {
        listeners.get(type)?.delete(cb);
      },
    };

    // instanceof HTMLElement チェックを通すため最小モックを用意
    const prevHTMLElement = globalThis.HTMLElement;
    class FakeHTMLElement {}
    Object.setPrototypeOf(triggerEl, FakeHTMLElement.prototype);
    Object.defineProperty(globalThis, 'HTMLElement', {
      configurable: true,
      value: FakeHTMLElement,
    });
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: fakeDoc,
    });

    try {
      const onClose = vi.fn();
      const detach = attachModalAccessibility(container, onClose);

      expect(fakeDoc.body.style.overflow).toBe('hidden');
      expect(firstBtnFocus).toHaveBeenCalledWith({ preventScroll: true });

      // Escape キー押下で onClose が呼ばれること
      const preventDefault = vi.fn();
      const stopPropagation = vi.fn();
      for (const cb of listeners.get('keydown') ?? []) {
        cb({ key: 'Escape', preventDefault, stopPropagation });
      }
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(preventDefault).toHaveBeenCalled();

      // 末尾ボタン上で Tab 押下すると先頭へフォーカスラップすること
      fakeDoc.activeElement = lastBtn as unknown as typeof triggerEl;
      for (const cb of listeners.get('keydown') ?? []) {
        cb({ key: 'Tab', shiftKey: false, preventDefault: vi.fn() });
      }
      expect(firstBtnFocus).toHaveBeenCalledTimes(2);

      // 解除時に overflow とトリガーへのフォーカスが復元されること
      detach();
      expect(fakeDoc.body.style.overflow).toBe('auto');
      expect(triggerFocus).toHaveBeenCalledWith({ preventScroll: true });
      expect(listeners.get('keydown')?.size ?? 0).toBe(0);
    } finally {
      Object.defineProperty(globalThis, 'document', {
        configurable: true,
        value: prevDocument,
      });
      Object.defineProperty(globalThis, 'HTMLElement', {
        configurable: true,
        value: prevHTMLElement,
      });
    }
  });

  it('attachDismissibleLayer は外側ポインタダウンと Escape で閉じる', () => {
    const prevDocument = globalThis.document;
    const prevNode = globalThis.Node;
    const listeners = new Map<string, Set<(event: unknown) => void>>();

    class FakeNode {}
    const outsideNode = new FakeNode();
    const insideNode = new FakeNode();
    const container = {
      contains: (node: unknown) => node === insideNode,
    } as unknown as HTMLElement;

    Object.defineProperty(globalThis, 'Node', {
      configurable: true,
      value: FakeNode,
    });
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        addEventListener: (type: string, cb: (event: unknown) => void) => {
          if (!listeners.has(type)) {
            listeners.set(type, new Set());
          }
          listeners.get(type)!.add(cb);
        },
        removeEventListener: (type: string, cb: (event: unknown) => void) => {
          listeners.get(type)?.delete(cb);
        },
      },
    });

    try {
      const onDismiss = vi.fn();
      const detach = attachDismissibleLayer(container, onDismiss);

      // 内側クリックでは閉じない
      for (const cb of listeners.get('pointerdown') ?? []) {
        cb({ target: insideNode });
      }
      expect(onDismiss).not.toHaveBeenCalled();

      // 外側クリックで閉じる
      for (const cb of listeners.get('pointerdown') ?? []) {
        cb({ target: outsideNode });
      }
      expect(onDismiss).toHaveBeenCalledTimes(1);

      // Escape でも閉じる
      for (const cb of listeners.get('keydown') ?? []) {
        cb({ key: 'Escape', preventDefault: vi.fn() });
      }
      expect(onDismiss).toHaveBeenCalledTimes(2);

      detach();
      expect(listeners.get('pointerdown')?.size ?? 0).toBe(0);
      expect(listeners.get('keydown')?.size ?? 0).toBe(0);
    } finally {
      Object.defineProperty(globalThis, 'document', {
        configurable: true,
        value: prevDocument,
      });
      Object.defineProperty(globalThis, 'Node', {
        configurable: true,
        value: prevNode,
      });
    }
  });
});
