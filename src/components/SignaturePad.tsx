import { useCallback, useEffect, useRef, useState } from 'react';
import { Eraser, Undo2 } from 'lucide-react';
import {
  appendSignatureSample,
  drawSignatureStrokes,
  exportSignaturePng,
  signatureHasInk,
  type SampleState,
  type SignatureStroke,
} from '../lib/signature';
import { Modal } from './Modal';

interface SignaturePadProps {
  open: boolean;
  memberName: string;
  saving: boolean;
  onClose: () => void;
  onSave: (png: Blob) => void;
}

const MIN_POINT_DISTANCE = 0.55;
const MIN_POINT_INTERVAL = 90;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function SignaturePad({ open, memberName, saving, onClose, onSave }: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<SignatureStroke[]>([]);
  const activePointerRef = useRef<number | null>(null);
  const sampleRef = useRef<SampleState | null>(null);
  const frameRef = useRef<number | null>(null);
  const [strokeCount, setStrokeCount] = useState(0);
  const [drawing, setDrawing] = useState(false);
  const [error, setError] = useState('');

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }
    const cssWidth = canvas.clientWidth;
    const cssHeight = canvas.clientHeight;
    if (!cssWidth || !cssHeight) {
      return;
    }
    const dpr = canvas.width / cssWidth;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);
    drawSignatureStrokes(ctx, strokesRef.current, (point) => ({
      x: point.x * cssWidth,
      y: point.y * cssHeight,
      width: Math.max(0.8, point.w * cssWidth),
    }));
  }, []);

  const scheduleRedraw = useCallback(() => {
    if (frameRef.current !== null) {
      return;
    }
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      redraw();
    });
  }, [redraw]);

  useEffect(() => {
    if (!open) {
      return;
    }
    strokesRef.current = [];
    activePointerRef.current = null;
    sampleRef.current = null;
    setStrokeCount(0);
    setDrawing(false);
    setError('');

    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const width = Math.max(1, Math.round(rect.width * dpr));
      const height = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      redraw();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, [open, redraw]);

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (saving || activePointerRef.current !== null) {
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    const canvas = event.currentTarget;
    event.preventDefault();
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Older browsers may refuse capture; drawing still works while the pointer stays inside.
    }
    activePointerRef.current = event.pointerId;

    const rect = canvas.getBoundingClientRect();
    const xPx = clamp(event.clientX - rect.left, 0, rect.width);
    const yPx = clamp(event.clientY - rect.top, 0, rect.height);
    const stroke: SignatureStroke = [];
    strokesRef.current.push(stroke);
    sampleRef.current = appendSignatureSample(
      stroke,
      {
        xPx,
        yPx,
        widthPx: rect.width,
        heightPx: rect.height,
        pressure: event.pressure,
        pointerType: event.pointerType,
        time: event.timeStamp || performance.now(),
      },
      null,
    );
    setStrokeCount(strokesRef.current.length);
    setDrawing(true);
    if (error) {
      setError('');
    }
    scheduleRedraw();
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerRef.current !== event.pointerId) {
      return;
    }
    if (event.cancelable) {
      event.preventDefault();
    }
    const stroke = strokesRef.current[strokesRef.current.length - 1];
    if (!stroke) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const nativeEvent = event.nativeEvent;
    const coalesced =
      typeof nativeEvent.getCoalescedEvents === 'function'
        ? nativeEvent.getCoalescedEvents()
        : [];
    const samples: PointerEvent[] = coalesced.length > 0 ? coalesced : [nativeEvent];

    let added = false;
    for (const sample of samples) {
      const xPx = clamp(sample.clientX - rect.left, 0, rect.width);
      const yPx = clamp(sample.clientY - rect.top, 0, rect.height);
      const previous = sampleRef.current;
      const time = sample.timeStamp || performance.now();
      if (previous) {
        const distance = Math.hypot(xPx - previous.lastX, yPx - previous.lastY);
        if (distance < MIN_POINT_DISTANCE && time - previous.lastT < MIN_POINT_INTERVAL) {
          continue;
        }
      }
      sampleRef.current = appendSignatureSample(
        stroke,
        {
          xPx,
          yPx,
          widthPx: rect.width,
          heightPx: rect.height,
          pressure: sample.pressure,
          pointerType: sample.pointerType || event.pointerType,
          time,
        },
        previous,
      );
      added = true;
    }
    if (added) {
      scheduleRedraw();
    }
  };

  const finishStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerRef.current !== event.pointerId) {
      return;
    }
    activePointerRef.current = null;
    sampleRef.current = null;
    setDrawing(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Capture was never taken; nothing to release.
    }
    scheduleRedraw();
  };

  const handleUndo = () => {
    if (saving || activePointerRef.current !== null) {
      return;
    }
    strokesRef.current.pop();
    setStrokeCount(strokesRef.current.length);
    setError('');
    redraw();
  };

  const handleClear = () => {
    if (saving || activePointerRef.current !== null) {
      return;
    }
    strokesRef.current = [];
    setStrokeCount(0);
    setError('');
    redraw();
  };

  const handleSave = async () => {
    const canvas = canvasRef.current;
    if (!canvas || saving) {
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const aspect = rect.width / Math.max(1, rect.height);
    if (!signatureHasInk(strokesRef.current, aspect)) {
      setError('Sign inside the box first — a single tap is too small to keep.');
      return;
    }
    try {
      const png = await exportSignaturePng(strokesRef.current, aspect);
      onSave(png);
    } catch {
      setError('Could not prepare your signature. Try clearing and signing again.');
    }
  };

  const busy = saving || drawing;

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!saving) {
          onClose();
        }
      }}
      eyebrow="YOUR SIGNATURE"
      title="Sign your name"
      size="lg"
    >
      <div className="signature-pad-stack">
        <p className="modal-lede">
          Sign with your finger or Apple Pencil inside the box. Take your time — undo or clear as
          many times as you like before saving.
        </p>

        <div className={`signature-pad${drawing ? ' is-drawing' : ''}`}>
          <canvas
            ref={canvasRef}
            className="signature-pad-canvas"
            aria-label={`Signature pad for ${memberName}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            onLostPointerCapture={finishStroke}
          />
          {strokeCount === 0 && !drawing ? (
            <div className="signature-pad-hint" aria-hidden="true">
              <span className="signature-pad-hint-line">Sign here</span>
              <small>with your finger</small>
            </div>
          ) : null}
          <span className="signature-pad-baseline" aria-hidden="true" />
        </div>

        <div className="signature-pad-toolbar">
          <div className="signature-pad-tools">
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={handleUndo}
              disabled={strokeCount === 0 || busy}
            >
              <Undo2 size={15} /> Undo
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={handleClear}
              disabled={strokeCount === 0 || busy}
            >
              <Eraser size={15} /> Clear
            </button>
          </div>
          <div className="signature-pad-actions">
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => void handleSave()}
              disabled={strokeCount === 0 || busy}
            >
              {saving ? 'Saving…' : 'Save signature'}
            </button>
          </div>
        </div>

        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}

        <p className="fine-print signature-pad-note">
          Saved on a transparent background — clean when placed on a form or PDF.
        </p>
      </div>
    </Modal>
  );
}
