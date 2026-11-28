// jsdom draws nothing: CodeMirror measures the view with these, and
// zeros are a fine answer for tests about structure. vitest.config.ts
// loads this before every test file.

// jsdom has no WebCrypto; the preview's digest check needs
// crypto.subtle, and Node's own implementation is the real one.
import { webcrypto } from 'node:crypto';

if (globalThis.crypto?.subtle === undefined) {
  Object.defineProperty(globalThis, 'crypto', {
    value: webcrypto,
    configurable: true,
  });
}

const zeroRect = {
  x: 0,
  y: 0,
  top: 0,
  bottom: 0,
  left: 0,
  right: 0,
  width: 0,
  height: 0,
  toJSON: () => ({}),
} as DOMRect;

Range.prototype.getClientRects = () =>
  ({
    length: 0,
    item: () => null,
    [Symbol.iterator]: [][Symbol.iterator],
  }) as unknown as DOMRectList;

Range.prototype.getBoundingClientRect = () => zeroRect;

if (typeof globalThis.requestAnimationFrame !== 'function') {
  globalThis.requestAnimationFrame = (cb: FrameRequestCallback): number =>
    setTimeout(() => cb(performance.now()), 0) as unknown as number;
  globalThis.cancelAnimationFrame = (id: number): void => {
    clearTimeout(id);
  };
}
