// Pick a single action at pointer-down. Never turn a blocked shortcut into ink.
export function selectionGesture(e: {ctrlKey: boolean; shiftKey: boolean; altKey: boolean},
  windows: boolean, zoom: boolean) {
  if (zoom) return 'ignore';
  if (!windows || !e.ctrlKey) return 'draw';
  if (e.altKey) return e.shiftKey ? 'ignore' : 'element';
  return e.shiftKey ? 'area' : 'draw';
}
