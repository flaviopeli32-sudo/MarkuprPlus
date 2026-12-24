import { createRequire } from 'node:module';
import type { CaptureSelection } from '../../shared/types';
const sharp = createRequire(import.meta.url)('sharp') as typeof import('sharp').default;

export async function selectionImage(file: string, selection: CaptureSelection) {
  const image = sharp(file, { limitInputPixels: 100_000_000 });
  const { width: w, height: h } = await image.metadata();
  if (!w || !h) throw Error('Missing frame dimensions');
  const a = selection.area;
  const px = (value: number, size: number) => Math.min(size - 1, Math.max(0, Math.round(value * size)));
  const x = px(a.x,w), y = px(a.y,h);
  const width = Math.max(1, Math.min(w, Math.round((a.x + a.width)*w)) - x);
  const height = Math.max(1, Math.min(h, Math.round((a.y + a.height)*h)) - y);
  const point = selection.point;
  const marker = point ? '<circle cx="' + px(point.x,w) + '" cy="' + px(point.y,h) + '" r="8"/>' : '';
  const shape = '<rect x="' + x + '" y="' + y + '" width="' + width + '" height="' + height + '"/>' + marker;
  const svg = '<svg width="' + w + '" height="' + h + '" xmlns="http://www.w3.org/2000/svg" fill="none">'
    + '<g stroke="white" stroke-width="5">' + shape + '</g><g stroke="#ed2240" stroke-width="3">' + shape + '</g></svg>';
  const full = await image.clone().composite([{ input: Buffer.from(svg) }]).png().toBuffer();
  const detail = await image.clone().extract({ left: x, top: y, width, height }).png().toBuffer();
  return { full, detail, pixels: { x, y, width, height, frameWidth: w, frameHeight: h } };
}
