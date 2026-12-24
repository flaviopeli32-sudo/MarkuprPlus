import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { BundleOptions, BundleSource } from '../../shared/types';

const stillName = /^\d{4,}-\d\d-\d\d-\d\d\.png$/i;
const sessionName = /^(?:marked-issue|frame|fb)-\d+(?:-detail)?\.png$/i;
const media = { audio: /^session-audio\.(webm|wav|mp3|m4a|ogg)$/i, video: /^session-recording\.(webm|mp4|mov|mkv)$/i };
const diagnostics = ['metadata.json', 'processing-trace.json', 'feedback-summary.md'];

interface Source extends BundleSource {
  path: string;
  still: boolean;
  files: string[];
  images: string[];
  modified: number;
}

async function entries(dir: string) {
  return readdir(dir, { withFileTypes: true }).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return [];
  });
}

// Never accept paths from the renderer. Resolve an opaque ID from local, direct children.
export async function listSources(root: string, stillRoot: string): Promise<Source[]> {
  const sources: Source[] = [];
  for (const still of [false, true]) {
    const parent = still ? join(stillRoot, 'Screenshots') : root;
    if (still && !(await entries(stillRoot)).some((e) => e.isDirectory() && e.name === 'Screenshots')) continue;
    for (const entry of await entries(parent)) {
      if (!entry.isDirectory() || (still ? !/^\d{4}-\d\d-\d\d$/.test(entry.name)
        : /^(Screenshots|Exports)$/i.test(entry.name))) continue;
      const path = join(parent, entry.name);
      const contents = await entries(path);
      const files = contents.filter((e) => e.isFile()).map((e) => e.name);
      if (!still && !files.includes('feedback-report.md')) continue;
      const images = still ? files.filter((f) => stillName.test(f))
        : contents.some((e) => e.name === 'screenshots' && e.isDirectory())
          ? (await entries(join(path, 'screenshots'))).filter((e) => e.isFile() && sessionName.test(e.name))
            .map((e) => 'screenshots/' + e.name) : [];
      if (still && !images.length) continue;
      images.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
      const modified = (await stat(join(path, files.includes('feedback-report.md')
        ? 'feedback-report.md' : images[images.length - 1]))).mtimeMs;
      sources.push({ id: createHash('sha256').update(path).digest('hex'), path, still, files, images, modified,
        title: still ? 'Screenshot · ' + entry.name : entry.name, photos: images.length,
        audio: files.some((f) => media.audio.test(f)), video: files.some((f) => media.video.test(f)),
        diagnostics: files.some((f) => diagnostics.includes(f)) });
    }
  }
  return sources.sort((a, b) => b.modified - a.modified);
}

export async function imageDigest(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

export async function exportBundle(source: Source, options: BundleOptions, root: string) {
  const hasReport = source.files.includes('feedback-report.md');
  let report = hasReport ? await readFile(join(source.path, 'feedback-report.md'), 'utf8') : '# Screenshot\n';
  const images = source.images.filter((image) => source.still || report.includes(image)
    || basename(image).startsWith('marked-issue-'));
  if (source.still) {
    const missing = images.filter((image) => !report.includes(image));
    if (missing.length) report = '# Screenshot\n\n' + missing.map((image) => `![${image}](./${image})\n`).join('\n') + report;
  }
  const keep = source.files.filter((file) => (options.audio && media.audio.test(file))
    || (options.video && media.video.test(file)) || (options.diagnostics && diagnostics.includes(file)));
  if (!options.markdown && !keep.length && !(options.photos && images.length)) throw new Error('Seleziona almeno un file.');
  const parent = join(root, 'Exports');
  await mkdir(parent, { recursive: true });
  const folder = await mkdtemp(join(parent, source.still ? 'Screenshot-' + basename(source.path) + '-' : 'Report-'));
  const unique = new Map<string, string>();
  const exported: string[] = [];
  if (options.photos) {
    for (const image of images) {
      const file = join(source.path, image);
      const digest = await imageDigest(file);
      const previous = unique.get(digest);
      if (previous) {
        report = report.replaceAll(image, previous);
        continue;
      }
      unique.set(digest, image);
      if (!source.still) await mkdir(join(folder, 'screenshots'), { recursive: true });
      const destination = join(folder, image);
      await copyFile(file, destination);
      exported.push(destination);
    }
  }
  for (const file of keep) await copyFile(join(source.path, file), join(folder, file));
  if (options.markdown) {
    const included = new Set([...unique.values(), ...keep]);
    report = report.replace(/(!?)\[([^\]\n]*)\]\((?:\.\/)?([^)\n]+)\)/g,
      (full, image, label, file) => {
        if (included.has(file)) return full;
        if (image && /\.png$/i.test(file)) return '';
        if (/^session-(?:audio|recording)\./.test(file)) return '';
        return full;
      }).replace(/^## Session (?:Recording|Audio)\s*\n(?=\s*(?:-\s*$|---|##|$))/gm, '')
      .replace(/^- (?:\*\*(?:Recording|Audio):\*\*)?[ \t]*$/gm, '');
    await writeFile(join(folder, 'feedback-report.md'), report, 'utf8');
  }
  return { folder, report, images: exported };
}
