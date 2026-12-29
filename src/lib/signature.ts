/**
 * Handwritten signature capture helpers: normalised stroke points, smooth
 * rendering and a trimmed, transparent PNG export for documents.
 */

export interface SignaturePoint {
  /** Horizontal position as a fraction of the pad width (0–1). */
  x: number;
  /** Vertical position as a fraction of the pad height (0–1). */
  y: number;
  /** Stroke width as a fraction of the pad width. */
  w: number;
}

export type SignatureStroke = SignaturePoint[];

export const SIGNATURE_INK = '#24101c';

export interface SampleState {
  lastX: number;
  lastY: number;
  lastT: number;
  lastWidthPx: number;
}

export interface PointerSample {
  xPx: number;
  yPx: number;
  widthPx: number;
  heightPx: number;
  pressure: number;
  pointerType: string;
  time: number;
}

export interface StrokeRenderPoint {
  x: number;
  y: number;
  width: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Ease the stroke thickness with finger speed, or with pen pressure when available. */
export function appendSignatureSample(
  stroke: SignatureStroke,
  sample: PointerSample,
  previous: SampleState | null,
): SampleState {
  const { xPx, yPx, widthPx, heightPx, pressure, pointerType, time } = sample;
  const baseWidth = clamp(widthPx * 0.0085, 2.4, 4.8);
  let targetWidth = baseWidth;

  if (pointerType === 'pen' && pressure > 0) {
    targetWidth = baseWidth * clamp(0.55 + pressure * 1.1, 0.55, 1.45);
  } else if (previous) {
    const elapsed = Math.max(1, time - previous.lastT);
    const distance = Math.hypot(xPx - previous.lastX, yPx - previous.lastY);
    const speed = distance / elapsed;
    targetWidth = baseWidth * clamp(1.3 - speed * 0.35, 0.55, 1.3);
  }

  const smoothedWidth = previous
    ? previous.lastWidthPx * 0.65 + targetWidth * 0.35
    : targetWidth;
  const finalWidth = Math.max(1.4, smoothedWidth);

  stroke.push({
    x: clamp(xPx / widthPx, 0, 1),
    y: clamp(yPx / heightPx, 0, 1),
    w: finalWidth / widthPx,
  });

  return { lastX: xPx, lastY: yPx, lastT: time, lastWidthPx: finalWidth };
}

function midpoint(a: StrokeRenderPoint, b: StrokeRenderPoint): StrokeRenderPoint {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    width: (a.width + b.width) / 2,
  };
}

function strokeQuadratic(
  ctx: CanvasRenderingContext2D,
  from: StrokeRenderPoint,
  control: StrokeRenderPoint,
  to: StrokeRenderPoint,
  steps = 6,
): void {
  let previous = from;
  for (let step = 1; step <= steps; step += 1) {
    const t = step / steps;
    const inv = 1 - t;
    const next: StrokeRenderPoint = {
      x: inv * inv * from.x + 2 * inv * t * control.x + t * t * to.x,
      y: inv * inv * from.y + 2 * inv * t * control.y + t * t * to.y,
      width: inv * inv * from.width + 2 * inv * t * control.width + t * t * to.width,
    };
    ctx.beginPath();
    ctx.lineWidth = Math.max(0.45, (previous.width + next.width) / 2);
    ctx.moveTo(previous.x, previous.y);
    ctx.lineTo(next.x, next.y);
    ctx.stroke();
    previous = next;
  }
}

function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: SignatureStroke,
  map: (point: SignaturePoint) => StrokeRenderPoint,
): void {
  const points = stroke.map(map);
  if (points.length === 0) {
    return;
  }
  if (points.length === 1) {
    const point = points[0];
    ctx.beginPath();
    ctx.arc(point.x, point.y, Math.max(0.55, point.width / 2), 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  let from = points[0];
  for (let index = 1; index < points.length - 1; index += 1) {
    const control = points[index];
    const to = midpoint(control, points[index + 1]);
    strokeQuadratic(ctx, from, control, to);
    from = to;
  }

  const last = points[points.length - 1];
  ctx.beginPath();
  ctx.lineWidth = Math.max(0.45, from.width);
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

/** Draw every stroke on a canvas, mapping normalised points to canvas pixels. */
export function drawSignatureStrokes(
  ctx: CanvasRenderingContext2D,
  strokes: readonly SignatureStroke[],
  map: (point: SignaturePoint) => StrokeRenderPoint,
  ink = SIGNATURE_INK,
): void {
  ctx.save();
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const stroke of strokes) {
    drawStroke(ctx, stroke, map);
  }
  ctx.restore();
}

/** True once the pad holds more than an accidental tap. */
export function signatureHasInk(strokes: readonly SignatureStroke[], aspect: number): boolean {
  const safeAspect = Number.isFinite(aspect) && aspect > 0.2 ? aspect : 2;
  let travel = 0;
  for (const stroke of strokes) {
    for (let index = 1; index < stroke.length; index += 1) {
      const dx = stroke[index].x - stroke[index - 1].x;
      const dy = (stroke[index].y - stroke[index - 1].y) / safeAspect;
      travel += Math.hypot(dx, dy);
    }
  }
  return travel >= 0.025;
}

const EXPORT_LONG_EDGE = 1400;
const EXPORT_REFERENCE_WIDTH = 1000;

/**
 * Render the strokes onto a transparent canvas trimmed to the ink, returning a
 * crisp PNG blob that drops cleanly onto PDFs and forms.
 */
export async function exportSignaturePng(
  strokes: readonly SignatureStroke[],
  aspect: number,
): Promise<Blob> {
  if (!strokes.some((stroke) => stroke.length > 0)) {
    throw new Error('Nothing to export.');
  }

  const safeAspect = Number.isFinite(aspect) && aspect > 0.2 ? aspect : 2;
  const referenceHeight = EXPORT_REFERENCE_WIDTH / safeAspect;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const stroke of strokes) {
    for (const point of stroke) {
      const x = point.x * EXPORT_REFERENCE_WIDTH;
      const y = point.y * referenceHeight;
      const radius = Math.max(1, (point.w * EXPORT_REFERENCE_WIDTH) / 2);
      minX = Math.min(minX, x - radius);
      maxX = Math.max(maxX, x + radius);
      minY = Math.min(minY, y - radius);
      maxY = Math.max(maxY, y + radius);
    }
  }

  if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) {
    throw new Error('Nothing to export.');
  }

  const span = Math.max(maxX - minX, maxY - minY);
  const padding = Math.max(10, span * 0.045);
  minX -= padding;
  maxX += padding;
  minY -= padding;
  maxY += padding;

  const rawWidth = maxX - minX;
  const rawHeight = maxY - minY;
  const scale = EXPORT_LONG_EDGE / Math.max(rawWidth, rawHeight);
  const outputWidth = Math.max(1, Math.round(rawWidth * scale));
  const outputHeight = Math.max(1, Math.round(rawHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outputWidth;
  canvas.height = outputHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas not available.');
  }

  drawSignatureStrokes(ctx, strokes, (point) => ({
    x: (point.x * EXPORT_REFERENCE_WIDTH - minX) * scale,
    y: (point.y * referenceHeight - minY) * scale,
    width: Math.max(1, point.w * EXPORT_REFERENCE_WIDTH * scale),
  }));

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Could not export the signature.'));
      }
    }, 'image/png');
  });
}
