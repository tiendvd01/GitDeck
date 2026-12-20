import { desktop } from '@/api'

export const isMac = /Mac|iPad|iPhone/.test(navigator.platform)

/** On macOS the window draws its traffic lights over the sidebar and toolbar. */
export const overlayTitleBar = desktop && isMac

/**
 * A shortcut written with macOS symbols, shown with words elsewhere:
 * keys('⌘', '1') is "⌘1" on a Mac and "Ctrl+1" on other systems.
 */
export function keys(...parts: string[]) {
  if (isMac) return parts.join('')
  const names: Record<string, string> = { '⌘': 'Ctrl', '⌃': 'Ctrl', '⌥': 'Alt', '⇧': 'Shift', '↩': 'Enter' }
  return [...new Set(parts.map(part => names[part] ?? part))].join('+')
}

/** True when an event target takes typed text, so single-key shortcuts must not fire. */
export function isTyping(target: EventTarget | null) {
  if (target instanceof HTMLInputElement && (target.type === 'checkbox' || target.type === 'radio')) return false
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
}
