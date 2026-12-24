// Schnittstelle steht fest, die Umsetzung kommt mit #10.
import type { GameInput, Instrument, Settings } from '../../shared/types'

export interface Input { readonly held: boolean[]; dispose(): void }

export function createInput(
  _keys: Settings['keys'], _instrument: Instrument,
  _songTimeAt: (perfMs: number) => number, _onInput: (input: GameInput) => void,
): Input {
  throw new Error('createInput: noch nicht umgesetzt (#10)')
}
