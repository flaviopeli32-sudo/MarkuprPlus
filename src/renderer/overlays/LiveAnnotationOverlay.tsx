import { selectionGesture } from '../components/selectionGesture';
import { isWindows } from '../../shared/hotkeys';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AnnotationColor,
  AnnotationEvent,
  AnnotationTool,
  NormalizedPoint,
  CaptureAnnotationOverlayState,
} from '../../shared/types';
import {
  createAnnotationScene,
  drawAnnotationScene,
  reduceAnnotationEvent,
  type AnnotationScene,
} from '../capture/annotationScene';
import {
  annotationDirection,
  createAnnotationOverlayModel,
  normalizeOverlayPoint,
  reduceAnnotationOverlay,
  type AnnotationOverlayAction,
  type AnnotationOverlayModel,
} from './annotationOverlayModel';
import { appendCoalescedAnnotationEvents } from './annotationEventQueue';
import { getContrastColor } from '../hooks/useTheme';

interface LiveAnnotationOverlayProps {
  overlayState: CaptureAnnotationOverlayState;
}

const TOOLS: Array<{ tool: AnnotationTool; label: string }> = [
  { tool: 'freehand', label: 'Pen' },
  { tool: 'circle', label: 'Circle' },
  { tool: 'highlight', label: 'Highlight' },
];
const COLORS: AnnotationColor[] = ['#ff3b30', '#ffcc00', '#34c759', '#0a84ff'];

function nextStrokeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `stroke-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function LiveAnnotationOverlay({ overlayState }: LiveAnnotationOverlayProps): React.ReactElement {
  const still = overlayState.still;
  const background = useRef<HTMLImageElement>(null);
  const [saving, setSaving] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<AnnotationScene>(createAnnotationScene());
  const modelRef = useRef<AnnotationOverlayModel>(createAnnotationOverlayModel(overlayState.sessionId));
  const sendChainRef = useRef<Promise<void>>(Promise.resolve());
  const pendingEventsRef = useRef<AnnotationEvent[]>([]);
  const flushFrameRef = useRef<number | null>(null);
  const [model, setModel] = useState(modelRef.current);
  const [editing, setEditing] = useState(false);
  const [anchor, setAnchor] = useState<NormalizedPoint | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!error) return;
    const timeout = window.setTimeout(() => setError(''), 1800);
    return () => window.clearTimeout(timeout);
  }, [error]);
  useEffect(() => {
    if (model.mode !== 'draw' || overlayState.zooming) {
      areaDrag.current = null;
      setSelection(null);
    }
  }, [model.mode, overlayState.zooming]);
  const busy = useRef(false);
  const areaDrag = useRef<{ start: NormalizedPoint; pointerId: number } | null>(null);
  const [selection, setSelection] = useState<React.CSSProperties | null>(null);
  const toolbar = useRef<HTMLElement>(null);
  const textInput = useRef<HTMLInputElement>(null);
  const direction = annotationDirection(
    overlayState.modifierKey ?? 'Command',
    overlayState.modifierInputAvailable !== false,
  );

  const renderScene = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const pixelRatio = Math.max(1, window.devicePixelRatio || 1);
    const physicalWidth = Math.round(width * pixelRatio);
    const physicalHeight = Math.round(height * pixelRatio);
    if (canvas.width !== physicalWidth || canvas.height !== physicalHeight) {
      canvas.width = physicalWidth;
      canvas.height = physicalHeight;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }
    const context = canvas.getContext('2d');
    if (!context) return;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, width, height);
    canvas.parentElement?.style.setProperty('--drawing-cursor', sceneRef.current.cursor ? 'none' : 'crosshair');
    drawAnnotationScene(context, sceneRef.current, { width, height });
  }, []);

  useEffect(() => {
    const onResize = () => renderScene();
    window.addEventListener('resize', onResize);
    renderScene();
    return () => window.removeEventListener('resize', onResize);
  }, [renderScene]);

  useEffect(() => {
    const result = reduceAnnotationOverlay(modelRef.current, {
      type: 'set-mode',
      mode: overlayState.mode,
    });
    modelRef.current = result.model;
    setModel(result.model);
  }, [overlayState.mode]);

  useEffect(() => window.markuprx.capture.onAnnotationEvent((event: AnnotationEvent) => {
    if (event.sessionId !== overlayState.sessionId) return;
    sceneRef.current = reduceAnnotationEvent(sceneRef.current, event);
    if (event.type === 'mode') {
      const result = reduceAnnotationOverlay(modelRef.current, { type: 'set-mode', mode: event.mode });
      modelRef.current = result.model;
      setModel(result.model);
    }
    renderScene();
  }), [overlayState.sessionId, renderScene]);

  const flushPendingEvents = useCallback(() => {
    flushFrameRef.current = null;
    const events = pendingEventsRef.current;
    pendingEventsRef.current = [];
    if (events.length === 0) return;
    sendChainRef.current = sendChainRef.current
      .catch(() => {})
      .then(async () => {
        for (const event of events) {
          const response = await window.markuprx.captureOverlay.sendAnnotation(event);
          if (!response.success) throw new Error(response.error || 'Annotation event was rejected.');
        }
      })
      .catch((error) => console.warn('[LiveAnnotationOverlay] Annotation send failed:', error));
  }, []);

  const queueEvents = useCallback((events: AnnotationEvent[], immediate: boolean) => {
    pendingEventsRef.current = appendCoalescedAnnotationEvents(pendingEventsRef.current, events);
    if (immediate) {
      if (flushFrameRef.current !== null) cancelAnimationFrame(flushFrameRef.current);
      flushPendingEvents();
      return;
    }
    if (flushFrameRef.current === null) {
      flushFrameRef.current = requestAnimationFrame(flushPendingEvents);
    }
  }, [flushPendingEvents]);

  useEffect(() => () => {
    if (flushFrameRef.current !== null) cancelAnimationFrame(flushFrameRef.current);
    flushPendingEvents();
  }, [flushPendingEvents]);

  const dispatch = useCallback((action: AnnotationOverlayAction) => {
    const result = reduceAnnotationOverlay(modelRef.current, action);
    modelRef.current = result.model;
    setModel(result.model);
    if (result.events.length === 0) return;
    for (const event of result.events) {
      sceneRef.current = reduceAnnotationEvent(sceneRef.current, event);
    }
    renderScene();
    if (!still) queueEvents(result.events, action.type !== 'pointer-move');
  }, [queueEvents, renderScene, still]);

  const pointFromEvent = (event: React.PointerEvent) => normalizeOverlayPoint(
    event.clientX,
    event.clientY,
    window.innerWidth,
    window.innerHeight,
  );

  useEffect(() => {
    if (model.mode !== 'draw') {
      areaDrag.current = null;
      setSelection(null);
      setEditing(false);
      setAnchor(null);
      setDraft('');
      setError('');
    }
  }, [model.mode]);

  const editText = useCallback(async (action: 'begin' | 'save' | 'cancel') => {
    if (busy.current) return false;
    busy.current = true;
    try {
      await sendChainRef.current;
      const text = draft.replace(/\s+/g, ' ').trim();
      const save = action === 'save' && anchor && text;
      const stroke = save && anchor ? {
        id: nextStrokeId(), tool: 'text' as const, color: modelRef.current.color,
        width: 0.023, points: [anchor], text,
      } : undefined;
      if (still) {
        if (stroke) {
          const sessionId = overlayState.sessionId;
          const started = reduceAnnotationEvent(sceneRef.current, { type: 'stroke-start', sessionId, stroke });
          sceneRef.current = reduceAnnotationEvent(started, { type: 'stroke-end', sessionId, strokeId: stroke.id });
          renderScene();
        }
      } else {
        const result = await window.markuprx.captureOverlay.sendAnnotation({
          type: 'text-edit', sessionId: overlayState.sessionId,
          action: action === 'begin' ? 'begin' : save ? 'save' : 'cancel',
          stroke,
        });
        if (!result.success) {
          setError(result.error || 'Cannot edit text');
          return false;
        }
      }
      setEditing(action === 'begin');
      setAnchor(null);
      setDraft('');
      setError('');
      return true;
    } catch {
      setError('Cannot edit text');
      return false;
    } finally {
      busy.current = false;
    }
  }, [anchor, draft, overlayState.sessionId, renderScene, still]);

  const finishStill = useCallback(async (save: boolean) => {
    if (saving) return;
    setSaving(true);
    try {
      let png: Uint8Array | null = null;
      if (save) {
        if (editing && !await editText('save')) return;
        const image = background.current;
        if (!image) throw new Error('Screenshot unavailable');
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Cannot create PNG');
        context.drawImage(image, 0, 0);
        drawAnnotationScene(context, { ...sceneRef.current, cursor: null }, canvas);
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('Cannot create PNG');
        png = new Uint8Array(await blob.arrayBuffer());
      }
      const note = sceneRef.current.completedStrokes.map((stroke) => stroke.text).filter(Boolean).join(' · ');
      const result = await window.markuprx.captureOverlay.finishStill(png, note);
      if (result.error) setError(result.error);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setSaving(false);
    }
  }, [editing, editText, saving]);

  const leaveDrawMode = useCallback(async () => {
    if (editing && !await editText('save')) return;
    void window.markuprx.capture.setAnnotationMode('interact');
  }, [editing, editText]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (editing) {
        if (event.isComposing) return;
        if (event.key === 'Escape' || event.key === 'Enter') {
          event.preventDefault();
          void editText(event.key === 'Escape' ? 'cancel' : 'save');
        }
        return;
      }
      if (event.key === 'Escape' && modelRef.current.mode === 'draw') {
        if (still) void finishStill(false);
        else void leaveDrawMode();
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        dispatch({ type: 'undo' });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dispatch, leaveDrawMode, editing, editText, finishStill, still]);

  return (
    <main
      aria-label="Live recording annotation layer"
      onPointerDown={(event) => {
        if (model.mode !== 'draw' || (event.target as HTMLElement).closest('[data-annotation-control]')) return;
        const point = pointFromEvent(event);
        if (!point || event.button !== 0) return;
        if (editing) {
          // Keep the browser's default mouse focus from stealing the new input.
          event.preventDefault();
          setAnchor(point);
          textInput.current?.focus();
          return;
        }
        const gesture = selectionGesture(event, !still && isWindows(), !!overlayState.zooming);
        if (gesture === 'ignore' || modelRef.current.activeStrokeId || areaDrag.current) return;
        if (gesture === 'element') {
          event.preventDefault();
          void window.markuprx.captureOverlay.sendAnnotation({
            type: 'capture-element', sessionId: overlayState.sessionId, point,
          }).then(result => setError(result.success ? 'Punto acquisito' : result.error || 'Errore cattura'))
            .catch(() => setError('Errore cattura'));
          return;
        }
        if (gesture === 'area') {
          event.preventDefault();
          setError('');
          event.currentTarget.setPointerCapture(event.pointerId);
          areaDrag.current = { start: point, pointerId: event.pointerId };
          return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        dispatch({ type: 'pointer-down', strokeId: nextStrokeId(), point });
      }}
      onPointerMove={(event) => {
        const drag = areaDrag.current;
        if (drag && drag.pointerId === event.pointerId) {
          const end = pointFromEvent(event);
          if (end) setSelection({
            left: Math.min(drag.start.x, end.x) * window.innerWidth,
            top: Math.min(drag.start.y, end.y) * window.innerHeight,
            width: Math.abs(drag.start.x - end.x) * window.innerWidth,
            height: Math.abs(drag.start.y - end.y) * window.innerHeight,
          });
          return;
        }
        if (model.mode !== 'draw' || !modelRef.current.activeStrokeId) return;
        const point = pointFromEvent(event);
        if (point) dispatch({ type: 'pointer-move', point });
      }}
      onPointerUp={(event) => {
        if (model.mode !== 'draw') return;
        const point = pointFromEvent(event);
        const drag = areaDrag.current;
        if (drag && drag.pointerId === event.pointerId) {
          areaDrag.current = null;
          setSelection(null);
          if (!point) return;
          const area = { x: Math.min(point.x, drag.start.x), y: Math.min(point.y, drag.start.y),
            width: Math.abs(point.x - drag.start.x), height: Math.abs(point.y - drag.start.y) };
          if (area.width * window.innerWidth < 4 || area.height * window.innerHeight < 4) return;
          void window.markuprx.captureOverlay.sendAnnotation({
            type: 'capture-area', sessionId: overlayState.sessionId, area,
          }).then((result) => setError(result.success ? 'Area selezionata' : result.error || 'Errore cattura'))
            .catch(() => setError('Errore cattura'));
          return;
        }
        if (point) dispatch({ type: 'pointer-up', point });
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      }}
      onPointerCancel={() => {
        areaDrag.current = null;
        setSelection(null);
        dispatch({ type: 'pointer-cancel' });
      }}
      style={{
        position: 'fixed',
        inset: 0,
        overflow: 'hidden',
        // A completely transparent pixel can pass through a layered window on Windows.
        background: model.mode === 'draw' && !still ? 'rgba(0,0,0,0.008)' : 'transparent',
        cursor: editing ? 'text' : still ? 'crosshair' : model.mode === 'draw' ? 'var(--drawing-cursor, crosshair)' : 'default',
        userSelect: 'none',
        touchAction: 'none',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
    >
      {still && (
        <img ref={background} src={still.image} alt="" draggable={false}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />
      )}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      />

      {selection && <div aria-hidden="true" style={{ position: 'fixed', pointerEvents: 'none',
        outline: '2px solid #53aeff', background: '#53aeff22', ...selection }} />}
      {editing && anchor && (
        <input
          data-annotation-control
          ref={textInput}
          autoFocus
          aria-label="Annotation text"
          placeholder="Type or paste · Enter ✓ · Esc ×"
          maxLength={500}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          style={{
            position: 'fixed', boxSizing: 'border-box', width: 'min(360px, 96vw)',
            left: `clamp(0px, ${anchor.x * 100}vw, max(0px, 100vw - 360px))`,
            top: still
              ? `clamp(${(toolbar.current?.getBoundingClientRect().bottom ?? 60) + 6}px, ${anchor.y * 100}vh, 100vh - 54px)`
              : `clamp(106px, ${anchor.y * 100}vh, ${(toolbar.current?.getBoundingClientRect().top ?? window.innerHeight - 124) - 54}px)`,
            background: '#101722', color: '#fff', fontSize: 17, padding: 10,
            border: '2px solid ' + model.color, borderRadius: 6, userSelect: 'text',
          }}
        />
      )}
      {(model.mode === 'draw' || overlayState.zooming || error) && <p
        role="note"
        data-annotation-control
        style={{
          position: 'fixed',
          left: '50%',
          bottom: 18,
          transform: 'translateX(-50%)',
          margin: 0,
          padding: '8px 12px',
          border: '1px solid rgba(255,255,255,.2)',
          borderRadius: 10,
          background: 'rgba(17,23,34,.9)',
          boxShadow: '0 8px 24px rgba(0,0,0,.28)',
          color: '#fff',
          fontSize: 13,
          fontWeight: 650,
          lineHeight: 1.35,
          pointerEvents: 'none',
          maxWidth: '95vw',
          textAlign: 'center',
        }}
      >
        {overlayState.zooming ? 'Zoom attivo · Usa la rotellina, poi rilascia Ctrl' : error || (editing ? (anchor ? 'Enter · Apply text    Esc · Cancel' : 'Click to place text') : still ? 'Draw or add text · Save PNG · Esc to cancel'
          : overlayState.modifierKey === 'Control' && overlayState.modifierInputAvailable !== false
            ? 'Ctrl disegna · +Alt clic elemento · +Maiusc ritaglia · +Spazio zoom' : direction)}
      </p>}

      {model.mode === 'draw' && (
        <section
          data-annotation-control
          ref={toolbar}
          aria-label="Annotation tools"
          style={{
            position: 'fixed',
            left: '50%',
            // The recording HUD occupies the top center of the display.
            ...(still ? { top: 14 } : { bottom: 64 }),
            width: 'max-content',
            maxWidth: 'calc(100vw - 16px)',
            boxSizing: 'border-box',
            flexWrap: 'wrap',
            justifyContent: 'center',
            transform: 'translateX(-50%)',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: 7,
            border: '1px solid rgba(255,255,255,.22)',
            borderRadius: 14,
            background: 'rgba(17,23,34,.94)',
            boxShadow: '0 12px 34px rgba(0,0,0,.38)',
            color: '#fff',
            cursor: 'default',
          }}
        >
          {TOOLS.map(({ tool, label }) => (
            <button
              key={tool}
              type="button"
              aria-pressed={!editing && model.tool === tool}
              onClick={async () => {
                if (!editing || await editText('save')) dispatch({ type: 'set-tool', tool });
              }}
              style={{
                padding: '7px 9px',
                borderRadius: 8,
                border: !editing && model.tool === tool ? '1px solid #69b4ff' : '1px solid rgba(255,255,255,.14)',
                background: !editing && model.tool === tool ? '#0a84ff' : 'rgba(255,255,255,.07)',
                color: !editing && model.tool === tool ? getContrastColor('#0a84ff') : '#fff',
                fontWeight: 650,
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          ))}
          <button
            type="button" aria-label="Text" title="Text" aria-pressed={editing}
            onClick={() => void editText(editing ? 'save' : 'begin')}
            style={editing ? doneButtonStyle : secondaryButtonStyle}
          >T</button>
          <span aria-hidden="true" style={{ width: 1, height: 22, background: 'rgba(255,255,255,.18)' }} />
          {COLORS.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={`Use ${color}`}
              aria-pressed={model.color === color}
              onClick={() => dispatch({ type: 'set-color', color })}
              style={{
                width: 24,
                height: 24,
                padding: 0,
                borderRadius: '50%',
                border: model.color === color ? '3px solid #fff' : '2px solid rgba(255,255,255,.42)',
                background: color,
                cursor: 'pointer',
              }}
            />
          ))}
          <button type="button" onClick={() => editing ? void editText('cancel') : dispatch({ type: 'undo' })} style={secondaryButtonStyle}>Undo</button>
          <button type="button" onClick={async () => {
            if (!editing || await editText('cancel')) dispatch({ type: 'clear' });
          }} style={secondaryButtonStyle}>Clear</button>
          {still ? (
            <>
              <button type="button" disabled={saving} onClick={() => void finishStill(false)} style={secondaryButtonStyle}>Cancel</button>
              <button type="button" disabled={saving} onClick={() => void finishStill(true)} style={doneButtonStyle}>
                {saving ? 'Saving…' : 'Save PNG'}
              </button>
            </>
          ) : <button type="button" onClick={leaveDrawMode} style={doneButtonStyle}>Done · Esc</button>}
        </section>
      )}
    </main>
  );
}

const secondaryButtonStyle: React.CSSProperties = {
  padding: '7px 9px',
  borderRadius: 8,
  border: '1px solid rgba(255,255,255,.14)',
  background: 'rgba(255,255,255,.07)',
  color: '#fff',
  cursor: 'pointer',
};

const doneButtonStyle: React.CSSProperties = {
  ...secondaryButtonStyle,
  background: '#fff',
  color: '#111827',
  fontWeight: 700,
};

export default LiveAnnotationOverlay;
