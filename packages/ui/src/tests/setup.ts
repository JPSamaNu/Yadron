/**
 * Vitest setup for `@yadron/ui` (task 11.4).
 *
 * Runs once before the test suite. Keep this file tiny — anything
 * more elaborate (global mocks, per-component fixtures) belongs in
 * co-located spec helpers so intent stays local to the test.
 *
 * Currently only stubs `window.matchMedia`: several components
 * (motion-sensitive transitions, theme toggles) read
 * `prefers-reduced-motion` / `prefers-color-scheme` at mount time.
 * jsdom ships without a `matchMedia` implementation, so without
 * this stub those components throw when mounted in a spec.
 */

// `@testing-library/jest-dom/vitest` would be imported here once it
// becomes a root devDependency. Intentionally omitted for now to
// avoid unpinned transitive deps before task 11.7 lands.

// Reka-UI's Select (and other pointer-event-driven primitives) call
// `element.hasPointerCapture()`, `setPointerCapture()`, and
// `releasePointerCapture()` which jsdom does not implement. Polyfill
// them as no-ops so tests can trigger pointer events without throwing.
if (typeof window !== 'undefined') {
  const noop = () => undefined;
  if (!HTMLElement.prototype.hasPointerCapture) {
    HTMLElement.prototype.hasPointerCapture = () => false;
  }
  if (!HTMLElement.prototype.setPointerCapture) {
    HTMLElement.prototype.setPointerCapture = noop;
  }
  if (!HTMLElement.prototype.releasePointerCapture) {
    HTMLElement.prototype.releasePointerCapture = noop;
  }

  // Reka-UI's Popper/Select uses `scrollIntoView` which jsdom lacks.
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = noop;
  }

  // jsdom doesn't define PointerEvent; Reka-UI dispatches pointer events
  // internally. Polyfill as a subclass of MouseEvent.
  if (typeof (globalThis as any).PointerEvent === 'undefined') {
    (globalThis as any).PointerEvent = class PointerEvent extends MouseEvent {
      readonly pointerId: number;
      readonly pointerType: string;
      readonly width: number;
      readonly height: number;
      readonly pressure: number;
      readonly tiltX: number;
      readonly tiltY: number;

      constructor(type: string, params: PointerEventInit & MouseEventInit = {}) {
        super(type, params);
        this.pointerId = params.pointerId ?? 0;
        this.pointerType = params.pointerType ?? '';
        this.width = params.width ?? 1;
        this.height = params.height ?? 1;
        this.pressure = params.pressure ?? 0;
        this.tiltX = params.tiltX ?? 0;
        this.tiltY = params.tiltY ?? 0;
      }
    };
  }
}

if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined, // deprecated but still called by some libs
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
}

// @tanstack/vue-virtual uses ResizeObserver to detect container size
// changes. jsdom does not implement it, so we provide a minimal stub
// that immediately invokes the callback with a mocked entry.
if (typeof window !== 'undefined' && typeof (globalThis as any).ResizeObserver === 'undefined') {
  (globalThis as any).ResizeObserver = class ResizeObserver {
    private callback: ResizeObserverCallback;
    constructor(callback: ResizeObserverCallback) {
      this.callback = callback;
    }
    observe(target: Element) {
      // Immediately invoke with a synthetic entry so the virtualizer
      // can read dimensions from the element.
      this.callback(
        [
          {
            target,
            contentRect: target.getBoundingClientRect(),
            borderBoxSize: [{ blockSize: 600, inlineSize: 800 }],
            contentBoxSize: [{ blockSize: 600, inlineSize: 800 }],
            devicePixelContentBoxSize: [{ blockSize: 600, inlineSize: 800 }],
          } as unknown as ResizeObserverEntry,
        ],
        this,
      );
    }
    unobserve() {}
    disconnect() {}
  };
}
