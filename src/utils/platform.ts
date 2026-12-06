// Editor platform helpers: shortcut labels follow the OS (⌘ on macOS, Ctrl elsewhere).
// Handlers already accept both (e.ctrlKey || e.metaKey).

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** 'Ctrl+Shift+Z' → '⌘⇧Z' on macOS, unchanged elsewhere. */
export function kbd(combo: string): string {
  if (!isMac) return combo;
  return combo.replace(/Ctrl\+/g, '⌘').replace(/Shift\+/g, '⇧').replace(/Alt\+/g, '⌥');
}
