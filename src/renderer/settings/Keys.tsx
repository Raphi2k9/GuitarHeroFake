import { useState, type KeyboardEvent } from 'react'
import { DEFAULT_SETTINGS, type InputAction, type Settings } from '../../shared/types'
import { t } from '../i18n'
import { findKeyConflicts } from '../input'
import { Button } from '../ui/Button'
import { useKeyNames } from '../ui/keyNames'

type Keys = Settings['keys']

const GROUPS: { title: string; actions: InputAction[] }[] = [
  { title: 'settings.guitar', actions: ['fret0', 'fret1', 'fret2', 'fret3', 'fret4', 'strum'] },
  { title: 'settings.drums', actions: ['pad0', 'pad1', 'pad2', 'pad3', 'pad4'] },
  { title: 'settings.both', actions: ['starPower', 'pause'] },
]
const SLOTS = [0, 1]

/** Belegt ein Feld neu. Dieselbe Taste steht nie doppelt da, und eine Taste bleibt immer übrig. */
export function assignKey(codes: readonly string[], slot: number, code: string | null): string[] {
  const next = [...codes]
  next[slot] = code ?? ''
  const used = [...new Set(next)].filter(Boolean)
  return used.length > 0 ? used : [...codes]
}

function KeySlot({ label, name, onAssign }: { label: string; name: string; onAssign: (code: string | null) => void }) {
  const [waiting, setWaiting] = useState(false)
  const onKeyDown = (event: KeyboardEvent) => {
    const remove = event.code === 'Delete'
    if (!waiting && !remove) return
    event.preventDefault()
    if (event.repeat || !event.code || event.code.startsWith('Meta')) return
    setWaiting(false)
    onAssign(remove ? null : event.code)
  }
  return (
    <button
      type="button" className={`button key-slot ${waiting ? 'waiting' : ''}`}
      aria-label={`${label}: ${waiting ? t('settings.pressKey') : name || t('settings.noKey')}`}
      onClick={() => setWaiting(true)} onBlur={() => setWaiting(false)} onKeyDown={onKeyDown}
    >
      {waiting ? t('settings.pressKey') : name || '–'}
    </button>
  )
}

export function KeyBindings({ keys, onChange }: { keys: Keys; onChange: (keys: Keys) => void }) {
  const nameOf = useKeyNames()
  const conflicts = (['guitar', 'drums'] as const).flatMap((instrument) =>
    findKeyConflicts(keys, instrument).map(({ code, actions }) => ({
      id: instrument + code,
      text: `${t(`settings.${instrument}`)}: ${nameOf(code)} = ${actions.map((action) => t(`settings.${action}`)).join(' + ')}`,
    })))
  return (
    <>
      <p className="muted">{t('settings.keysHelp')}</p>
      <div className="key-groups">
        {GROUPS.map(({ title, actions }) => (
          <div key={title} role="group" aria-label={t(title)}>
            <h3>{t(title)}</h3>
            {actions.map((action) => (
              <div key={action} className="key-row">
                <span>{t(`settings.${action}`)}</span>
                {SLOTS.map((slot) => (
                  <KeySlot
                    key={slot} label={t(`settings.${action}`)} name={keys[action][slot] ? nameOf(keys[action][slot]) : ''}
                    onAssign={(code) => onChange({ ...keys, [action]: assignKey(keys[action], slot, code) })}
                  />
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
      <div role="status">
        {conflicts.length > 0 && <p className="error">{t('settings.conflict')}</p>}
        {conflicts.map(({ id, text }) => <p key={id} className="error">{text}</p>)}
      </div>
      <Button onClick={() => onChange(DEFAULT_SETTINGS.keys)}>{t('settings.resetKeys')}</Button>
      <KeyTest nameOf={nameOf} />
    </>
  )
}

/** Zeigt, welche Tasten die Tastatur gleichzeitig meldet. */
function KeyTest({ nameOf }: { nameOf: (code: string) => string }) {
  const [held, setHeld] = useState<string[]>([])
  return (
    <div className="field">
      <span>{t('settings.keyTest')}</span>
      <div
        className="key-test" tabIndex={0} role="application" aria-label={t('settings.keyTest')}
        onBlur={() => setHeld([])}
        onKeyDown={(event) => {
          if (event.code === 'Tab') return // der Weg wieder hinaus
          event.preventDefault()
          if (!event.repeat) setHeld((codes) => [...codes.filter((code) => code !== event.code), event.code])
        }}
        onKeyUp={(event) => setHeld((codes) => codes.filter((code) => code !== event.code))}
      >
        {held.length > 0 ? held.map((code) => <kbd key={code}>{nameOf(code)}</kbd>) : <span className="muted">{t('settings.keyTestStart')}</span>}
      </div>
      <p className="muted">{t('settings.keyTestHelp')}</p>
    </div>
  )
}
