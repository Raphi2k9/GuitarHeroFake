import type { GameInput, InputAction, Instrument, Settings } from '../../shared/types'

const FRETS: InputAction[] = ['fret0', 'fret1', 'fret2', 'fret3', 'fret4']
const PADS: InputAction[] = ['pad0', 'pad1', 'pad2', 'pad3', 'pad4']

/** Scrollen und Alt-Menü stören auch dann, wenn die Taste nicht belegt ist. */
const BROWSER_KEYS = new Set([
  'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End',
  'AltLeft', 'AltRight',
])
const OWN_KEYBOARD_USE = 'input, textarea, select, [contenteditable], dialog, [role="dialog"], [role="alertdialog"]'

/** Die ersten 5 Aktionen sind die Spuren 0–4. */
const actionsFor = (instrument: Instrument): InputAction[] =>
  [...(instrument === 'drums' ? PADS : [...FRETS, 'strum' as const]), 'starPower', 'pause']

export interface Input {
  /** Index = Spur. Bleibt dasselbe Array, darf also einmal gemerkt und pro Bild gelesen werden. */
  readonly held: boolean[]
  dispose(): void
}

/** Jeder echte Tastendruck meldet `down`, auch wenn die Aktion schon über eine andere Taste gehalten wird:
 *  Zwei Anschlagtasten im Wechsel sind zwei Anschläge. `down: false` kommt erst, wenn alle Tasten oben sind. */
export function createInput(
  keys: Settings['keys'], instrument: Instrument,
  songTimeAt: (perfMs: number) => number, onInput: (input: GameInput) => void,
): Input {
  const actions = actionsFor(instrument)
  const held = FRETS.map(() => false)
  const pressed = new Set<string>()

  const actionsOn = (code: string) => actions.filter((action) => keys[action].includes(code))

  function emit(action: InputAction, down: boolean, event: Event): void {
    const lane = actions.indexOf(action)
    if (lane < held.length) held[lane] = down
    onInput({ action, down, timeMs: songTimeAt(event.timeStamp) })
  }

  /** Textfelder und Dialoge brauchen ihre Tasten selbst. */
  function usedElsewhere(event: KeyboardEvent): boolean {
    return Boolean((event.target as Partial<Element> | null)?.closest?.(OWN_KEYBOARD_USE))
  }

  function preventDefault(event: KeyboardEvent): void {
    if (BROWSER_KEYS.has(event.code) || actionsOn(event.code).length > 0) event.preventDefault()
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (usedElsewhere(event)) return
    preventDefault(event)
    if (event.repeat) return
    pressed.add(event.code)
    for (const action of actionsOn(event.code)) emit(action, true, event)
  }

  function release(code: string, event: Event): void {
    if (!pressed.delete(code)) return
    for (const action of actionsOn(code)) {
      if (!keys[action].some((other) => pressed.has(other))) emit(action, false, event)
    }
  }

  function onKeyUp(event: KeyboardEvent): void {
    if (!usedElsewhere(event)) preventDefault(event)
    // Auch im Dialog loslassen, sonst hängt ein Bund, der beim Öffnen noch gedrückt war.
    release(event.code, event)
  }

  function onBlur(event: Event): void {
    for (const code of [...pressed]) release(code, event)
    emit('pause', true, event)
  }

  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', onBlur)
  return {
    held,
    dispose() {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    },
  }
}

export interface KeyConflict { code: string; actions: InputAction[] }

/** Tasten, die bei diesem Instrument mehr als eine Aktion auslösen. */
export function findKeyConflicts(keys: Settings['keys'], instrument: Instrument): KeyConflict[] {
  const actions = actionsFor(instrument)
  return [...new Set(actions.flatMap((action) => keys[action]))]
    .map((code) => ({ code, actions: actions.filter((action) => keys[action].includes(code)) }))
    .filter((conflict) => conflict.actions.length > 1)
}
