import { expect, it } from 'vitest';
import { recordingGestures } from '../../src/renderer/components/recordingGestures';

it('lists drawing, area, zoom and text controls for Windows recording', () => {
  const gestures = recordingGestures(false, true);
  expect(gestures.map(entry => entry.keys)).toEqual([
    'Ctrl+Trascina', 'Ctrl+Shift+Trascina', 'Ctrl+Spazio', 'Ctrl+Alt+Clic', 'Pulsante T', 'Done',
  ]);
  expect(gestures[2].description).toContain('rotellina');
  expect(recordingGestures(true, false).map(entry => entry.keys)).not.toContain('Ctrl+Spazio');
});
