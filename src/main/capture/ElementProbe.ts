import { execFile } from 'node:child_process';
import { join } from 'node:path';
import type { CaptureBounds, CaptureTarget, CaptureSelection, NormalizedPoint } from '../../shared/types';

type Probe = Pick<CaptureSelection, 'area' | 'element' | 'matched'>;
const pending = new Map<string, Promise<Probe | null>>();
let running = 0;
const clamp = (v: number, max = 1) => Math.min(max, Math.max(0, v));
export function pointArea(point: NormalizedPoint, frame: CaptureBounds) {
  const width = Math.min(1, 200 / frame.width);
  const height = Math.min(1, 100 / frame.height);
  return { x: clamp(point.x - width / 2, 1 - width), y: clamp(point.y - height / 2, 1 - height), width, height };
}
export function normalizeHit(hit: CaptureBounds & NonNullable<CaptureSelection['element']>, frame: CaptureBounds,
  point: NormalizedPoint): Probe | null {
  const x = clamp((hit.x - frame.x) / frame.width);
  const y = clamp((hit.y - frame.y) / frame.height);
  const width = clamp((hit.x + hit.width - frame.x) / frame.width) - x;
  const height = clamp((hit.y + hit.height - frame.y) / frame.height) - y;
  if (![x,y,width,height].every(Number.isFinite) || width <= 0 || height <= 0 || width * height > 0.85
    || point.x < x - 1/frame.width || point.x > x + width + 1/frame.width
    || point.y < y - 1/frame.height || point.y > y + height + 1/frame.height) return null;
  const { name, role, app, automationId, ariaRole } = hit;
  return { matched: true, area: { x, y, width, height }, element: { name, role, app, automationId, ariaRole } };
}
export function startElementProbe(session: string, revision: number, point: NormalizedPoint, bounds: CaptureBounds,
  target: CaptureTarget, toPixels: (p: NormalizedPoint) => NormalizedPoint) {
  if (!process.resourcesPath || running >= 3) return;
  const id = target.kind === 'window' ? target.nativeWindowId : '0';
  if (!/^\d+$/.test(id) || (target.kind === 'window' && id === '0')) return;
  const key = session + ':' + revision;
  const pos = toPixels({ x: Math.round(bounds.x + point.x * bounds.width), y: Math.round(bounds.y + point.y * bounds.height) });
  const origin = toPixels({ x: Math.round(bounds.x), y: Math.round(bounds.y) });
  const end = toPixels({ x: Math.round(bounds.x + bounds.width), y: Math.round(bounds.y + bounds.height) });
  const frame = { ...origin, width: end.x - origin.x, height: end.y - origin.y };
  running++;
  const task = new Promise<Probe | null>((resolve) => {
    execFile(join(process.resourcesPath, 'build', 'ElementProbe.exe'),
      [String(pos.x), String(pos.y), String(process.pid), id], { windowsHide: true, timeout: 2400, maxBuffer: 8192 },
      (err, output) => {
        try { resolve(err ? null : normalizeHit(JSON.parse(output), frame, point)); }
        catch { resolve(null); }
      });
  }).catch(() => null).finally(() => { running--; });
  pending.set(key, task);
  if (pending.size > 400) pending.delete(pending.keys().next().value!);
}
export function takeProbe(session: string, revision: number) {
  const key = session + ':' + revision;
  const result = pending.get(key);
  pending.delete(key);
  return result;
}
