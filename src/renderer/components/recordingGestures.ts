import { isMacOS, isWindows } from '../../shared/hotkeys';

export function recordingGestures(mac = isMacOS(), windows = isWindows()) {
  const modifier = mac ? 'Cmd' : 'Ctrl';
  return [
    { id: 'draw-live', label: 'Disegna durante la registrazione', keys: modifier + '+Trascina',
      description: 'Tieni premuto ' + modifier + ' finché appare la barra in basso. Trascina, rilascia e fai clic per salvare.' },
    ...(windows ? [
      { id: 'crop-live', label: 'Cattura un’area', keys: 'Ctrl+Shift+Trascina',
        description: 'Trascina sul video e rilascia prima il mouse. Il ritaglio viene salvato con il tempo.' },
      { id: 'zoom-live', label: 'Zoom della pagina', keys: 'Ctrl+Spazio',
        description: 'Tieni Ctrl, tocca Spazio e gira la rotellina sulla pagina. Rilascia Ctrl per uscire.' },
      { id: 'element-live', label: 'Indica testo, icona o pulsante', keys: 'Ctrl+Alt+Clic',
        description: 'Tieni Ctrl, attendi la barra, poi Alt sinistro e clic sinistro. Salva il punto, la vista e il dettaglio. Nome e ruolo se disponibili.' },
    ] : []),
    { id: 'text-live', label: 'Inserisci una nota', keys: 'Pulsante T',
      description: 'Fai clic su T nella barra, poi sul punto da annotare. Scrivi o incolla e premi Invio.' },
    { id: 'finish-live', label: 'Torna alla pagina', keys: 'Done',
      description: 'Usa Draw e Done sulla barra del timer anche senza tenere premuto ' + modifier + '.' },
  ];
}
