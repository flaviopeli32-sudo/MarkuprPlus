import { expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chooseScreen, saveStill } from '../../src/main/capture/StillScreenshot';

it('selects by display ID regardless of order and never guesses on multiple monitors', () => {
  const sources = ['3', '1', '2'].map(display_id => ({ display_id }));
  expect(chooseScreen(sources, '2', false)).toBe(sources[2]);
  expect(chooseScreen(sources, '4', false)).toBeUndefined();
  expect(chooseScreen([sources[1]], '4', true)).toBe(sources[1]);
});

it('numbers PNG files by local day and keeps previous captures across restarts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'still-'));
  const date = new Date(2026, 11, 21, 22, 3, 5);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  try {
    await expect(saveStill(root, date, new Uint8Array(4))).rejects.toThrow();
    const first = await saveStill(root, date, png);
    expect(first).toBe(join(root, 'Screenshots', '2026-12-21', '0001-22-03-05.png'));
    expect(await saveStill(root, date, png)).toContain('0002-22-03-05.png');
    expect(await readFile(first)).toEqual(png);
    expect(await saveStill(root, new Date(2026, 11, 22), png)).toContain('0001-00-00-00.png');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
