import { DIFFICULTIES, INSTRUMENTS, type SongMeta } from '../../shared/types'
import { t } from '../i18n'
import { Button } from '../ui/Button'
import type { Loadout } from './library'

const REASONS = { guitar: 'songs.noGuitar', rhythm: 'songs.noRhythm', drums: 'songs.noDrums' }

function Choice<T extends string>({ label, all, enabled, value, onChange }: {
  label: string; all: readonly T[]; enabled: readonly T[]; value: T; onChange: (value: T) => void
}) {
  return (
    <div className="choice" role="group" aria-label={label}>
      <span className="muted">{label}</span>
      {all.map((option) => (
        <Button
          key={option} aria-pressed={option === value} aria-disabled={!enabled.includes(option)}
          onClick={() => { if (enabled.includes(option)) onChange(option) }}
        >
          {t(`songs.${option}`)}
        </Button>
      ))}
    </div>
  )
}

/** Instrument und Schwierigkeit. Was es im Lied nicht gibt, ist gesperrt und wird darunter erklärt. */
export function LoadoutPicker({ song, value, onChange }: { song: SongMeta; value: Loadout; onChange: (value: Loadout) => void }) {
  const instruments = INSTRUMENTS.filter((name) => song.available[name])
  const difficulties = song.available[value.instrument] ?? []
  return (
    <>
      <Choice
        label={t('songs.instrument')} all={INSTRUMENTS} enabled={instruments} value={value.instrument}
        onChange={(instrument) => onChange({ ...value, instrument })}
      />
      <Choice
        label={t('songs.difficulty')} all={DIFFICULTIES} enabled={difficulties} value={value.difficulty}
        onChange={(difficulty) => onChange({ ...value, difficulty })}
      />
      <p className="muted reasons">
        {INSTRUMENTS.filter((name) => !song.available[name]).map((name) => <span key={name}>{t(REASONS[name])}</span>)}
        {difficulties.length < DIFFICULTIES.length && <span>{t('songs.missingDifficulty')}</span>}
      </p>
    </>
  )
}
