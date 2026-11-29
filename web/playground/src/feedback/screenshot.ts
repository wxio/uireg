// Zero-dependency DOM-to-PNG screenshot capturer.
//
// Clones document.body into an SVG <foreignObject>, inlines drawn computed
// styles without CSS custom properties, preserves live form control values,
// skips scripts and closed dialogs, lifts open modal dialogs, and rasterizes
// the SVG onto a <canvas> to produce a PNG Blob.

/** Result returned by takeDomScreenshot. */
export interface DomShotResult {
  readonly png: Blob;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
}

/** Minimal keyboard event shape checked by isScreenshotKey. */
export interface KeyLike {
  readonly code: string;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}

/** Check whether a keyboard event matches Alt+Shift+S. */
export function isScreenshotKey(ev: KeyLike): boolean {
  return ev.code === 'KeyS' && ev.altKey && ev.shiftKey && !ev.ctrlKey && !ev.metaKey;
}

/** Return standard computed CSS property names on the document, excluding --* custom properties. */
export function drawnProperties(doc: Document = document): string[] {
  const win = doc.defaultView ?? (typeof window !== 'undefined' ? window : null);
  const root = doc.documentElement ?? doc.body;
  if (win === null || root === null) {
    return [];
  }
  const computed = win.getComputedStyle(root);
  const props: string[] = [];
  for (let i = 0; i < computed.length; i += 1) {
    const name = computed.item(i);
    if (name !== '' && !name.startsWith('--')) {
      props.push(name);
    }
  }
  return props;
}

function escapeXmlAttr(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function stripCustomProperties(el: HTMLElement): void {
  const toRemove: string[] = [];
  for (let i = 0; i < el.style.length; i += 1) {
    const name = el.style.item(i);
    if (name.startsWith('--')) {
      toRemove.push(name);
    }
  }
  for (const name of toRemove) {
    el.style.removeProperty(name);
  }
}

function inlineElementStyles(
  liveEl: Element,
  cloneEl: HTMLElement,
  baseProps: readonly string[],
  win: Window | null,
): void {
  stripCustomProperties(cloneEl);
  if (win === null) return;
  const computed = win.getComputedStyle(liveEl);
  const seen = new Set<string>();

  for (const prop of baseProps) {
    if (prop.startsWith('--')) continue;
    seen.add(prop);
    const val = computed.getPropertyValue(prop);
    if (val !== '') {
      cloneEl.style.setProperty(prop, val);
    }
  }

  for (let i = 0; i < computed.length; i += 1) {
    const prop = computed.item(i);
    if (prop === '' || prop.startsWith('--') || seen.has(prop)) continue;
    const val = computed.getPropertyValue(prop);
    if (val !== '') {
      cloneEl.style.setProperty(prop, val);
    }
  }

  if (liveEl instanceof HTMLElement) {
    for (let i = 0; i < liveEl.style.length; i += 1) {
      const prop = liveEl.style.item(i);
      if (prop === '' || prop.startsWith('--')) continue;
      const val = liveEl.style.getPropertyValue(prop);
      if (val !== '') {
        cloneEl.style.setProperty(prop, val);
      }
    }
  }
}

function syncFormControl(liveEl: Element, cloneEl: Element): void {
  const tag = liveEl.tagName.toUpperCase();
  if (tag === 'INPUT') {
    const liveInput = liveEl as HTMLInputElement;
    const cloneInput = cloneEl as HTMLInputElement;
    const type = (liveInput.type || '').toLowerCase();
    if (type === 'checkbox' || type === 'radio') {
      if (liveInput.checked) {
        cloneInput.setAttribute('checked', 'checked');
      } else {
        cloneInput.removeAttribute('checked');
      }
    } else {
      cloneInput.setAttribute('value', liveInput.value);
    }
  } else if (tag === 'TEXTAREA') {
    const liveTa = liveEl as HTMLTextAreaElement;
    const cloneTa = cloneEl as HTMLTextAreaElement;
    cloneTa.textContent = liveTa.value;
    cloneTa.value = liveTa.value;
  } else if (tag === 'SELECT') {
    const liveSel = liveEl as HTMLSelectElement;
    const cloneSel = cloneEl as HTMLSelectElement;
    const count = Math.min(liveSel.options.length, cloneSel.options.length);
    for (let i = 0; i < count; i += 1) {
      if (liveSel.options[i].selected) {
        cloneSel.options[i].setAttribute('selected', 'selected');
      } else {
        cloneSel.options[i].removeAttribute('selected');
      }
    }
  }
}

function isDialogOpen(el: Element): boolean {
  const dialog = el as HTMLDialogElement;
  return Boolean(dialog.open) || el.hasAttribute('open');
}

function walkPair(
  liveEl: Element,
  cloneEl: Element,
  baseProps: readonly string[],
  win: Window | null,
): void {
  const tag = liveEl.tagName.toUpperCase();
  if (tag === 'SCRIPT') {
    cloneEl.remove();
    return;
  }

  if (tag === 'DIALOG' && !isDialogOpen(liveEl)) {
    cloneEl.remove();
    return;
  }

  if (cloneEl instanceof HTMLElement) {
    inlineElementStyles(liveEl, cloneEl, baseProps, win);
  }

  syncFormControl(liveEl, cloneEl);

  if (tag === 'DIALOG' && cloneEl instanceof HTMLElement) {
    cloneEl.style.position = 'fixed';
    cloneEl.style.zIndex = '2147483647';
    cloneEl.style.display = 'block';
    cloneEl.style.boxShadow =
      '0 0 0 100vmax rgba(0, 0, 0, 0.45), 0 12px 32px rgba(0, 0, 0, 0.35)';
  }

  const pairs: Array<[Element, Element]> = [];
  const childCount = Math.min(liveEl.children.length, cloneEl.children.length);
  for (let i = 0; i < childCount; i += 1) {
    pairs.push([liveEl.children[i], cloneEl.children[i]]);
  }
  for (const [liveChild, cloneChild] of pairs) {
    walkPair(liveChild, cloneChild, baseProps, win);
  }
}

/**
 * Clone body into an XHTML-backed SVG <foreignObject> string with drawn
 * computed styles inlined, form values copied, scripts and closed dialogs
 * stripped, and open dialogs lifted to the top.
 */
export function buildSvgSnapshot(
  body: HTMLElement,
  width: number,
  height: number,
  bgColor: string,
  doc: Document = document,
): string {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const bg = bgColor.trim() || '#ffffff';
  const win = doc.defaultView ?? (typeof window !== 'undefined' ? window : null);
  const baseProps = drawnProperties(doc);

  const clone = body.cloneNode(true) as HTMLElement;
  walkPair(body, clone, baseProps, win);

  clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  clone.style.margin = '0';
  clone.style.width = `${w}px`;
  clone.style.minHeight = `${h}px`;
  if (!clone.style.backgroundColor || clone.style.backgroundColor === 'transparent') {
    clone.style.backgroundColor = bg;
  }

  const serializer = new XMLSerializer();
  const xhtml = serializer.serializeToString(clone);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
    `<rect width="100%" height="100%" fill="${escapeXmlAttr(bg)}"/>`,
    `<foreignObject x="0" y="0" width="${w}" height="${h}">${xhtml}</foreignObject>`,
    '</svg>',
  ].join('');
}

function pickBackgroundColor(doc: Document, win: Window): string {
  const candidates = [doc.body, doc.documentElement];
  for (const el of candidates) {
    if (!el) continue;
    const bg = win.getComputedStyle(el).backgroundColor;
    if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') {
      return bg;
    }
  }
  return '#ffffff';
}

/** Capture the current DOM viewport as a PNG Blob scaled by devicePixelRatio. */
export async function takeDomScreenshot(
  doc: Document = document,
  win: Window = window,
): Promise<DomShotResult> {
  const width = Math.max(1, Math.round(win.innerWidth || doc.documentElement.clientWidth || 1024));
  const height = Math.max(
    1,
    Math.round(win.innerHeight || doc.documentElement.clientHeight || 768),
  );
  const scale = Math.max(1, win.devicePixelRatio || 1);
  const bgColor = pickBackgroundColor(doc, win);
  const svg = buildSvgSnapshot(doc.body, width, height, bgColor, doc);
  const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = doc.createElement('img');
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('SVG snapshot failed to decode as an image'));
    el.src = dataUrl;
  });

  const canvas = doc.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (ctx === null) {
    throw new Error('canvas 2d context is unavailable');
  }
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0, width, height);

  const png = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) {
        reject(new Error('canvas failed to encode DOM screenshot as PNG'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });

  return {
    png,
    width: canvas.width,
    height: canvas.height,
    scale,
  };
}
