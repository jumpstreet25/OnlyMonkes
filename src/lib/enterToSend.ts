/**
 * Web composer: Enter sends, Shift+Enter makes a new line. Never while an IME is composing
 * (Enter confirms the candidate there), and never with Ctrl/Alt/Meta held.
 */
export function isEnterToSend(e: { key?: string; shiftKey?: boolean; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean; isComposing?: boolean; keyCode?: number }): boolean {
  if (e.key !== "Enter") return false;
  if (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return false;
  if (e.isComposing || e.keyCode === 229) return false;
  return true;
}
