import { dialog, ipcMain, shell, type BrowserWindow } from 'electron';
import { IPC_CHANNELS, type AppSettings, type BundleOptions } from '../../shared/types';
import { exportBundle, listSources } from './AnnotationBundle';
import { rewriteBundle } from '../ai/RewriteBundle';

export function registerBundleHandlers(
  host: () => BrowserWindow | null, root: () => string, stillRoot: () => string,
  settings: () => AppSettings | undefined,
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
      || [options.photos, options.markdown, options.audio, options.video, options.diagnostics, options.rewrite]
        .some((value) => typeof value !== 'boolean') || (options.rewrite && !options.markdown)) {
      throw new Error('Esportazione non disponibile.');
    }
    busy = true;
    try {
      const source = (await listSources(root(), stillRoot())).find((s) => s.id === options.id);
      if (!source) throw new Error('Sessione non trovata.');
      const bundle = await exportBundle(source, options, root());
      let message = 'Esportazione locale completata.';
      if (options.rewrite) {
        const config = settings();
        const provider = config?.analysisProvider;
        if (provider === 'ollama' || provider === 'codex-cli') {
          const model = config?.analysisModelsByProvider?.[provider]?.trim();
          const name = provider === 'ollama' ? 'Ollama locale' : 'Codex CLI';
          const consent = await dialog.showMessageBox(window, {
            type: 'question', title: name, message: 'Riscrivere il report con ' + name + (model ? ' (' + model + ')' : '') + '?',
            detail: source.title + ' · Markdown e ' + bundle.images.length + ' immagini selezionate. Audio e video esclusi.',
            buttons: ['Solo esportazione', 'Usa ' + name], defaultId: 0, cancelId: 0,
          });
          if (consent.response === 1) {
            try {
              message = name + ' · ' + await rewriteBundle(bundle, provider, model);
            } catch (error) {
              message = 'Copia locale salvata. ' + String(error);
            }
          }
        } else message = 'Copia locale salvata. Scegli Ollama o Codex CLI nelle impostazioni.';
      }
      const problem = await shell.openPath(bundle.folder);
      return { folder: bundle.folder, message: problem ? message + ' ' + bundle.folder : message };
    } finally {
      busy = false;
    }
  });
}
