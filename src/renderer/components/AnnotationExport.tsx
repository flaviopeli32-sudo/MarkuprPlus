import React, { useEffect, useRef, useState } from 'react';
import type { BundleOptions, BundleSource } from '../../shared/types';

const defaults = (source?: BundleSource): BundleOptions => ({
  id: source?.id || '', markdown: true, photos: !!source?.photos,
  audio: false, video: false, diagnostics: false, rewrite: false,
});

export function AnnotationExport({ close, preferred }: { close: () => void; preferred?: string | null }) {
  const panel = useRef<HTMLDialogElement>(null);
  const [sources, setSources] = useState<BundleSource[]>([]);
  const [options, setOptions] = useState(defaults());
  const [provider, setProvider] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('Caricamento…');
  const current = sources.find((s) => s.id === options.id);
  useEffect(() => {
    const dialog = panel.current;
    dialog?.showModal();
    let active = true;
    window.markuprx.bundles.list().then((items: BundleSource[]) => {
      if (!active) return;
      setSources(items);
      window.markuprx.settings.getAll().then(({ analysisProvider }) => {
        if (active) setProvider(analysisProvider === 'ollama' ? 'Ollama' : analysisProvider === 'codex-cli' ? 'Codex' : '');
      }).catch(() => { /* Keep local export available. */ });
      setOptions(defaults(items.find((s) => s.title === preferred?.split(/[\\/]/).pop()) || items[0]));
      setStatus(items.length ? '' : 'Nessuna cattura salvata.');
    }).catch(() => setStatus('Impossibile leggere le sessioni.'));
    return () => { active = false; dialog?.close(); };
  }, [preferred]);

  const check = (key: Exclude<keyof BundleOptions, 'id'>, title: string) => (
    <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', cursor: 'pointer' }}>
      <input type="checkbox" checked={options[key]} disabled={busy} style={{ width: 16, height: 16 }}
        onChange={(e) => {
          setOptions({ ...options, [key]: e.target.checked, ...(key === 'markdown' ? { rewrite: false } : {}) });
          setStatus('');
        }} />
      {title}
    </label>
  );
  const submit = async () => {
    setBusy(true);
    setStatus(options.rewrite ? 'Preparazione del report…' : 'Esportazione…');
    try {
      const result = await window.markuprx.bundles.export(options);
      setStatus(result.message);
      setOptions((prev) => ({ ...prev, rewrite: false }));
    } catch (error) {
      setStatus(String(error));
    } finally { setBusy(false); }
  };
  return (
    <dialog ref={panel} aria-label="Esporta annotazioni" onCancel={(event) => {
      event.preventDefault();
      if (!busy) close();
    }} style={{ margin: 'auto', padding: 20, width: 'min(380px, 94vw)', maxHeight: '94vh', overflow: 'auto',
      background: 'var(--bg-primary, #202631)', color: 'var(--text-primary, white)', fontSize: 14,
      borderRadius: 16, border: '1px solid var(--border-default)', boxShadow: '0 0 0 100vmax #0006' }}>
      <h2 style={{ fontSize: 19, marginBottom: 14 }}>Esporta annotazioni</h2>
      {current && (<>
        <select aria-label="Sessione" disabled={busy} value={options.id} style={{ width: '100%', padding: 8, marginBottom: 10 }}
          onChange={(e) => { setOptions(defaults(sources.find((s) => s.id === e.target.value))); setStatus(''); }}>
          {sources.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
        </select>
        {check('markdown', 'Report Markdown')}
        {!!current.photos && check('photos', 'Screenshot')}
        {current.audio && check('audio', 'Audio')}
        {current.video && check('video', 'Video')}
        {current.diagnostics && check('diagnostics', 'Diagnostica')}
        {options.markdown && <div style={{ borderTop: '1px solid var(--border-default)', paddingTop: 6, marginTop: 8 }}>
          {provider ? check('rewrite', 'Riscrivi una copia con ' + provider)
            : <small>Per riscrivere il report scegli Ollama o Codex CLI in Settings → Advanced.</small>}
        </div>}
      </>)}
      <p role="status" style={{ fontSize: 12, margin: '10px 0 14px', lineHeight: 1.45, overflowWrap: 'anywhere' }}>
        {status || (options.rewrite ? (provider === 'Ollama' ? 'Ollama locale. Con un modello visivo, fino a 10 immagini da 5 MB ciascuna.'
          : 'Solo report e immagini selezionate saranno inviati dopo la conferma.') : 'Salvataggio locale. Gli originali restano nella loro cartella.')}
      </p>
      <div style={{ display: 'flex', gap: 10 }}>
        <button type="button" className="ff-shell__secondary-btn" disabled={busy} onClick={close}>Chiudi</button>
        <button type="button" className="ff-shell__primary-btn" onClick={submit}
          disabled={busy || !current || !(options.markdown || options.photos || options.audio || options.video || options.diagnostics)}>
          Esporta
        </button>
      </div>
    </dialog>
  );
}
