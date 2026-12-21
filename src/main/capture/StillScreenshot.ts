import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export function chooseScreen<T extends { display_id: string }>(
  sources: T[], displayId: string, singleDisplay: boolean,
): T | undefined {
  return sources.find((source) => source.display_id === displayId)
    ?? (singleDisplay && sources.length === 1 ? sources[0] : undefined);
}

export async function saveStill(root: string, date: Date, png: Uint8Array): Promise<string> {
  const magic = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!(png instanceof Uint8Array) || png.length > 64 * 1024 * 1024
    || png.length < 24 || !magic.every((byte, i) => png[i] === byte)) {
    throw new Error('Invalid PNG or screenshot exceeds 64 MB.');
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
  const folder = join(root, 'Screenshots', day);
  await mkdir(folder, { recursive: true });
  let next = 1;
  for (const file of await readdir(folder)) {
    const match = /^(\d{1,9})-.*\.png$/i.exec(file);
    if (match) next = Math.max(next, Number(match[1]) + 1);
  }
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join('-');
  const path = join(folder, `${String(next).padStart(4, '0')}-${time}.png`);
  await writeFile(path, png, { flag: 'wx' });
  return path;
}
