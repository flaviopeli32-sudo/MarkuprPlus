import { dialog, ipcMain, shell, type BrowserWindow } from 'electron';
import { IPC_CHANNELS, type BundleOptions } from '../../shared/types';
import { exportBundle, listSources } from './AnnotationBundle';
import { rewriteBundle } from '../ai/RewriteBundle';

export function registerBundleHandlers(
  host: () => BrowserWindow | null, root: () => string, stillRoot: () => string,
): void {
  let busy = false;
  ipcMain.handle(IPC_CHANNELS.BUNDLE_LIST, async (event) => {
    if (event.sender !== host()?.webContents) return [];
    return (await listSources(root(), stillRoot())).map(({ id, title, photos, audio, video, diagnostics }) =>
      ({ id, title, photos, audio, video, diagnostics }));
  });
  ipcMain.handle(IPC_CHANNELS.BUNDLE_EXPORT, async (event, options: BundleOptions) => {
    const window = host();
    if (!window || event.sender !== window.webContents || busy || !options
      || [options.photos, options.markdown, options.audio, options.video, options.diagnostics, options.codex]
        .some((value) => typeof value !== 'boolean') || (options.codex && !options.markdown)) {
      throw new Error('Esportazione non disponibile.');
    }
    busy = true;
    try {
      const source = (await listSources(root(), stillRoot())).find((s) => s.id === options.id);
      if (!source) throw new Error('Sessione non trovata.');
      const bundle = await exportBundle(source, options, root());
      let message = 'Esportazione locale completata.';
      if (options.codex) {
        const consent = await dialog.showMessageBox(window, {
          type: 'question', title: 'Codex CLI', message: 'Inviare il report a Codex per la riscrittura?',
          detail: source.title + ' · Markdown e ' + bundle.images.length + ' immagini. Audio, video e diagnostica restano locali.',
          buttons: ['Solo locale', 'Invia a Codex'], defaultId: 0, cancelId: 0,
        });
        if (consent.response === 1) {
          try {
            message = 'Codex · ' + await rewriteBundle(bundle);
          } catch (error) {
            message = 'Copia locale salvata. ' + String(error);
          }
        }
      }
      const problem = await shell.openPath(bundle.folder);
      return { folder: bundle.folder, message: problem ? message + ' ' + bundle.folder : message };
    } finally {
      busy = false;
    }
  });
}
