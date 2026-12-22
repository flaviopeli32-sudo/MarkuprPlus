import { afterEach, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rewriteBundle } from '../../src/main/ai/RewriteBundle';
import { codexCliDiscovery } from '../../src/main/ai/CodexCliDiscovery';
import * as runner from '../../src/main/ai/CliProcessRunner';

const roots: string[] = [];
async function fixture() {
  const folder = await mkdtemp(join(tmpdir(), 'rewrite-'));
  roots.push(folder);
  const image = join(folder, 'a.png');
  await writeFile(image, 'test');
  const report = '00:34 Nota ![screen](a.png)';
  await writeFile(join(folder, 'feedback-report.md'), report);
  return { folder, images: [image], report };
}
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

it.each([true, false])('uses only local Ollama and respects vision support (%s)', async (vision) => {
  const bundle = await fixture();
  const discover = vi.spyOn(codexCliDiscovery, 'discover');
  const post = vi.fn().mockResolvedValueOnce(Response.json({ capabilities: vision ? ['vision'] : [] }))
    .mockResolvedValueOnce(Response.json({ message: { content: 'Riscritto' }, eval_count: 7, prompt_eval_count: 8 }));
  vi.stubGlobal('fetch', post);
  const result = await rewriteBundle(bundle, 'ollama', 'modello');
  expect(post.mock.calls.map(([url]) => url)).toEqual(['http://127.0.0.1:11434/api/show','http://127.0.0.1:11434/api/chat']);
  const body = JSON.parse(post.mock.calls[1][1].body);
  expect(body.model).toBe('modello');
  expect(body.messages[0].images).toEqual(vision ? ['dGVzdA=='] : undefined);
  expect(body.messages[0].content).toContain(bundle.report);
  expect(result).toContain('15 token');
  expect(await readFile(join(bundle.folder, 'feedback-ollama.md'), 'utf8')).toContain('Riscritto');
  expect(await readFile(join(bundle.folder, 'feedback-report.md'), 'utf8')).toBe(bundle.report);
  expect(discover).not.toHaveBeenCalled();
});

it('does not send report data to a remote model or fall back on error', async () => {
  const bundle = await fixture();
  const discover = vi.spyOn(codexCliDiscovery, 'discover');
  const post = vi.fn().mockResolvedValueOnce(Response.json({ remote_host: 'https://example.com' }))
    .mockRejectedValueOnce(new Error('offline'));
  vi.stubGlobal('fetch', post);
  for (const model of ['foo:cloud', 'remote', 'unavailable']) {
    await expect(rewriteBundle(bundle, 'ollama', model)).rejects.toThrow();
  }
  expect(post).toHaveBeenCalledTimes(2);
  expect(post.mock.calls.every(([url]) => url.endsWith('/api/show'))).toBe(true);
  expect(discover).not.toHaveBeenCalled();
  expect(await readdir(bundle.folder)).toHaveLength(2);
});

it('uses the selected Codex model only on the Codex route', async () => {
  const bundle = await fixture();
  vi.spyOn(codexCliDiscovery, 'discover').mockResolvedValue({ ready: true, executablePath: '/tmp/codex' } as never);
  const run = vi.spyOn(runner, 'runCliProcess').mockImplementation(async ({args}) => {
    await writeFile(args[args.indexOf('--output-last-message') + 1], 'Riscritto');
    return { exitCode: 0, stdout: '', stderr: '', timedOut: false, truncated: false };
  });
  await rewriteBundle(bundle, 'codex-cli', 'my-model');
  expect(run.mock.calls[0][0].args).toEqual(expect.arrayContaining(['--model', 'my-model', '--image', bundle.images[0]]));
  expect(await readFile(join(bundle.folder, 'feedback-codex.md'), 'utf8')).toContain('Riscritto');
});
