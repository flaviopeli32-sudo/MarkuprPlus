import { it, expect } from 'vitest';
import { normalizeHit, pointArea } from '../../src/main/capture/ElementProbe';
import { selectionGesture } from '../../src/renderer/components/selectionGesture';

it('separates all modifiers and suppresses conflicting gestures', () => {
  for (const [shiftKey,altKey,action] of [[false,false,'draw'],[true,false,'area'],
    [false,true,'element'],[true,true,'ignore']] as const) {
    const keys = { ctrlKey: true, shiftKey, altKey };
    expect(selectionGesture(keys,true,false)).toBe(action);
    expect(selectionGesture(keys,true,true)).toBe('ignore');
    expect(selectionGesture(keys,false,false)).toBe('draw');
  }
});
it('clips a partial hit on a secondary display and rejects unrelated objects', () => {
  const frame = { x: -1800, y: 120, width: 1200, height: 900 };
  const rect = { x: -1850, y: 120, width: 350, height: 90, name: 'Salva' };
  expect(normalizeHit(rect,frame,{ x: 0.1, y: 0.05 })?.area).toEqual({ x:0, y:0, width:0.25, height:0.1 });
  expect(normalizeHit(rect,frame,{ x: 0.8, y: 0.8 })).toBeNull();
  const a = pointArea({x:1,y:1},frame);
  expect(a.x+a.width).toBe(1);
  expect(a.y+a.height).toBe(1);
});
