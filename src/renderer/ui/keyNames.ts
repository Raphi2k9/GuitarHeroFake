import { useEffect, useState } from 'react'
import { t } from '../i18n'

/** KeyboardEvent.code → Aufschrift der Taste. `layout` kennt nur Tasten, die ein Zeichen schreiben. */
export function keyName(code: string, layout?: ReadonlyMap<string, string>): string {
  const character = layout?.get(code)
  if (character) return character === 'ß' ? character : character.toUpperCase()
  const name = t(`keys.${code}`)
  return name === `keys.${code}` ? code.replace(/^(Key|Digit)/, '').replace('Numpad', 'Num ') : name
}

/** Benennt Tasten nach dem Tastaturlayout: Auf einer deutschen Tastatur heißt KeyY „Z“. */
export function useKeyNames(): (code: string) => string {
  const [layout, setLayout] = useState<ReadonlyMap<string, string>>()
  useEffect(() => { navigator.keyboard?.getLayoutMap().then(setLayout, console.warn) }, [])
  return (code) => keyName(code, layout)
}
