import { expect, it } from 'vitest';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { saveStill } from '../../src/main/capture/StillScreenshot';
import { exportBundle, listSources } from '../../src/main/output/AnnotationBundle';
import { usageLabel } from '../../src/main/ai/RewriteBundle';

it('keeps notes ordered and reuses a single identical image without changing originals', async () => {
  const root = await mkdtemp(join(tmpdir(), 'export-'));
  const date = new Date(2026, 11, 21, 22, 3, 5);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  try {
    await saveStill(root, date, png, 'Prima');
    await saveStill(root, date, png, 'Seconda');
    const [day] = await listSources(root, root);
    for (const file of ['session-audio.webm', 'session-recording.webm', 'metadata.json']) {
      await writeFile(join(day.path, file), 'test');
    }
    const [source] = await listSources(root, root);
    const options = { id: source.id, markdown: true, photos: true, audio: false, video: false, diagnostics: false, rewrite: false };
    const bundle = await exportBundle(source, options, root);
    expect(bundle.report).toMatch(/Prima.*0001-22-03-05.png.*Seconda.*0001-22-03-05.png/s);
    expect(await readdir(bundle.folder)).toHaveLength(2);
    expect((await listSources(root, root))[0].photos).toBe(2);
    const other = await exportBundle(source, { ...options, audio: true, photos: false }, root);
    expect(other.report).not.toContain('.png');
    expect((await readdir(other.folder)).sort()).toEqual(['feedback-report.md', 'session-audio.webm']);
  } finally { await rm(root, { recursive: true, force: true }); }
});

it('does not count the cached part twice or invent missing usage', () => {
  expect(usageLabel('{"type":"turn.completed","usage":{"input_tokens":120,"cached_input_tokens":100,"output_tokens":30}}')).toContain('150 token');
  expect(usageLabel('')).toContain('non comunicati');
});
