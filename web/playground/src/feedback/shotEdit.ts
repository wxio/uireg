// Pure crop and annotation model plus canvas renderer for screenshots.
//
// Stores non-destructive crop bounds and vector marks (rectangle, arrow,
// freehand pen, and text stamp) in image-pixel coordinates.

/** Two-dimensional coordinate in image or canvas space. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Axis-aligned rectangle in image-pixel coordinates. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Annotation mark drawn on top of a screenshot. */
export type Mark =
  | {
      readonly kind: 'rect';
      readonly rect: Rect;
      readonly color?: string;
    }
  | {
      readonly kind: 'arrow';
      readonly from: Point;
      readonly to: Point;
      readonly color?: string;
    }
  | {
      readonly kind: 'pen';
      readonly points: readonly Point[];
      readonly color?: string;
    }
  | {
      readonly kind: 'text';
      readonly at: Point;
      readonly text: string;
      readonly color?: string;
    };

/** Non-destructive edit state for one captured screenshot. */
export interface ShotEdit {
  readonly crop?: Rect;
  readonly marks: readonly Mark[];
}

/** Interactive tool names exposed by the screenshot editor. */
export type MarkTool = 'crop' | 'rect' | 'arrow' | 'pen' | 'text';

/** Default stroke and fill color for annotation marks. */
export const DEFAULT_MARK_COLOR = '#e11d48';

/** Create an empty screenshot edit with no crop and no marks. */
export function emptyEdit(): ShotEdit {
  return { marks: [] };
}

/** Report whether an edit has a crop region or at least one mark. */
export function hasEdit(edit: ShotEdit | undefined): boolean {
  if (edit === undefined) return false;
  return edit.crop !== undefined || edit.marks.length > 0;
}

/** Extract every non-empty trimmed text stamp from an edit in order. */
export function textsOf(edit: ShotEdit | undefined): string[] {
  if (edit === undefined) return [];
  const out: string[] = [];
  for (const mark of edit.marks) {
    if (mark.kind !== 'text') continue;
    const trimmed = mark.text.trim();
    if (trimmed.length > 0) {
      out.push(trimmed);
    }
  }
  return out;
}

/** Build a rectangle with non-negative width and height from two corner points. */
export function normalizeRect(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(b.x - a.x),
    h: Math.abs(b.y - a.y),
  };
}

/** Clamp a point to the rectangle [0, w] x [0, h]. */
export function clampPoint(p: Point, w: number, h: number): Point {
  const maxX = Math.max(0, w);
  const maxY = Math.max(0, h);
  return {
    x: Math.min(maxX, Math.max(0, p.x)),
    y: Math.min(maxY, Math.max(0, p.y)),
  };
}

/** Convert a point from displayed canvas coordinates into image-pixel coordinates. */
export function canvasToImage(
  pt: Point,
  canvasW: number,
  canvasH: number,
  imgW: number,
  imgH: number,
): Point {
  if (canvasW <= 0 || canvasH <= 0 || imgW <= 0 || imgH <= 0) {
    return { x: 0, y: 0 };
  }
  const scaled: Point = {
    x: (pt.x / canvasW) * imgW,
    y: (pt.y / canvasH) * imgH,
  };
  return clampPoint(scaled, imgW, imgH);
}

/** Draw one annotation mark onto a 2D canvas context. */
export function drawMark(
  ctx: CanvasRenderingContext2D,
  mark: Mark,
  scale: number = 1,
): void {
  const s = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const color = mark.color ?? DEFAULT_MARK_COLOR;

  ctx.save();
  try {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 3 * s;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    switch (mark.kind) {
      case 'rect': {
        ctx.strokeRect(mark.rect.x, mark.rect.y, mark.rect.w, mark.rect.h);
        break;
      }
      case 'arrow': {
        const { from, to } = mark;
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const angle = Math.atan2(dy, dx);
        const headLen = 14 * s;
        const spread = Math.PI / 6;

        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(to.x, to.y);
        ctx.lineTo(
          to.x - headLen * Math.cos(angle - spread),
          to.y - headLen * Math.sin(angle - spread),
        );
        ctx.lineTo(
          to.x - headLen * Math.cos(angle + spread),
          to.y - headLen * Math.sin(angle + spread),
        );
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'pen': {
        if (mark.points.length === 0) break;
        if (mark.points.length === 1) {
          const p = mark.points[0];
          ctx.beginPath();
          ctx.arc(p.x, p.y, 1.5 * s, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        ctx.beginPath();
        ctx.moveTo(mark.points[0].x, mark.points[0].y);
        for (let i = 1; i < mark.points.length; i += 1) {
          ctx.lineTo(mark.points[i].x, mark.points[i].y);
        }
        ctx.stroke();
        break;
      }
      case 'text': {
        const trimmed = mark.text.trim();
        if (trimmed.length === 0) break;
        const fontSize = Math.round(16 * s);
        ctx.font = `bold ${fontSize}px sans-serif`;
        ctx.textBaseline = 'top';
        ctx.lineWidth = 4 * s;
        ctx.strokeStyle = '#ffffff';
        ctx.strokeText(trimmed, mark.at.x, mark.at.y);
        ctx.fillStyle = color;
        ctx.fillText(trimmed, mark.at.x, mark.at.y);
        break;
      }
    }
  } finally {
    ctx.restore();
  }
}

function clampCrop(crop: Rect | undefined, imgW: number, imgH: number): Rect {
  if (crop === undefined) {
    return { x: 0, y: 0, w: imgW, h: imgH };
  }
  const x = Math.min(imgW, Math.max(0, crop.x));
  const y = Math.min(imgH, Math.max(0, crop.y));
  const w = Math.min(imgW - x, Math.max(0, crop.w));
  const h = Math.min(imgH - y, Math.max(0, crop.h));
  if (w < 1 || h < 1) {
    return { x: 0, y: 0, w: imgW, h: imgH };
  }
  return { x, y, w, h };
}

/** Render a cropped and annotated PNG Blob from a source image and ShotEdit. */
export async function renderEditedShot(
  source: CanvasImageSource,
  imgW: number,
  imgH: number,
  edit: ShotEdit,
  scale: number = 1,
  doc: Document = document,
): Promise<Blob> {
  if (imgW <= 0 || imgH <= 0) {
    throw new Error('source image has zero dimensions');
  }
  const region = clampCrop(edit.crop, imgW, imgH);
  const outW = Math.max(1, Math.round(region.w));
  const outH = Math.max(1, Math.round(region.h));

  const canvas = doc.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (ctx === null) {
    throw new Error('canvas 2d context is unavailable');
  }

  ctx.drawImage(source, region.x, region.y, region.w, region.h, 0, 0, outW, outH);
  ctx.save();
  ctx.translate(-region.x, -region.y);
  for (const mark of edit.marks) {
    drawMark(ctx, mark, scale);
  }
  ctx.restore();

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) {
        reject(new Error('canvas failed to encode edited PNG'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}
