import type { CSSProperties } from 'react'
import { LANE_SHAPES } from '../highway/shapes'
import { t } from '../i18n'
import type { ScreenProps } from '../navigation'
import { LANE_COLORS } from '../ui/lanes'
import '../ui/title.css'
import { Wordmark } from '../ui/Wordmark'

// Das Menü ist die Notenbahn von der Seite: fünf Einträge, fünf Spuren, der Fluchtpunkt liegt rechts.
// 16 Einheiten = 1rem, die Tasten liegen auf x = 0.
const ROW = 64
const EDGE = 2.5 * ROW + 6
const VANISH_X = 960
const VIEW_BOX = `0 ${-EDGE} ${VANISH_X} ${2 * EDGE}`
const SHAPE_SIZE = 46

const shrink = (depth: number) => 1 / (1 + depth)
const xAt = (depth: number) => VANISH_X * (1 - shrink(depth))
const laneY = (lane: number) => (lane - 2) * ROW
const outline = (lane: number, scale: number) =>
  LANE_SHAPES[lane]!.map(([x, y]) => `${x * SHAPE_SIZE * scale},${-y * SHAPE_SIZE * scale}`).join(' ')

const BEATS = Array.from({ length: 16 }, (_, i) => (i + 1) * 0.24)
const NOTES = [
  { lane: 1, depth: 0.48 }, { lane: 3, depth: 0.96 }, { lane: 0, depth: 0.96 }, { lane: 4, depth: 1.44 },
  { lane: 2, depth: 1.92 }, { lane: 1, depth: 2.4 }, { lane: 3, depth: 2.88 },
]

function Neck() {
  return (
    <svg className="neck" viewBox={VIEW_BOX} aria-hidden>
      <path className="board" d={`M0 ${-EDGE}L${VANISH_X} 0 0 ${EDGE}Z`} />
      {BEATS.map((depth, i) => (
        <path
          key={depth} className={i % 4 === 3 ? 'measure' : 'beat'}
          d={`M${xAt(depth)} ${-EDGE * shrink(depth)}V${EDGE * shrink(depth)}`}
        />
      ))}
      <path className="rail magenta" d={`M0 ${-EDGE}L${VANISH_X} 0`} />
      <path className="rail cyan" d={`M0 ${EDGE}L${VANISH_X} 0`} />
    </svg>
  )
}

/** Liegen über den Saiten, die zu den Einträgen gehören. */
function Notes() {
  return (
    <svg className="neck" viewBox={VIEW_BOX} aria-hidden>
      {NOTES.map(({ lane, depth }) => (
        <polygon
          key={`${lane} ${depth}`} points={outline(lane, 1)} fill={LANE_COLORS[lane]}
          transform={`translate(${xAt(depth)} ${laneY(lane) * shrink(depth)}) scale(${shrink(depth)})`}
        />
      ))}
    </svg>
  )
}

const demo = { songId: 'demo', instrument: 'guitar', difficulty: 'easy' } as const
const result = { score: 0, stars: 0, hits: 0, misses: 0, maxCombo: 0, accuracy: 0, fullCombo: false }

export function Title({ navigate }: ScreenProps<'title'>) {
  const entries: [text: string, open: () => void][] = [
    ['common.solo', () => navigate('songs')],
    ['common.online', () => navigate('online')],
    ['common.practice', () => navigate('practice')],
    ['common.settings', () => navigate('settings')],
    ['common.quit', () => window.close()],
  ]
  return (
    <main className="title">
      <h1 aria-label={t('common.title')}><Wordmark /></h1>
      <nav>
        <Neck />
        {entries.map(([text, open], lane) => (
          <button
            key={text} autoFocus={lane === 0} style={{ '--lane': LANE_COLORS[lane] } as CSSProperties}
            onClick={open} onMouseEnter={(event) => event.currentTarget.focus()}
          >
            {t(text)}
            <svg aria-hidden>
              <path className="string" d={`M0 0L${VANISH_X} ${-laneY(lane)}`} />
              <polygon className="key" points={outline(lane, 1)} />
              <polygon className="light" points={outline(lane, 0.62)} />
            </svg>
          </button>
        ))}
        <Notes />
      </nav>
      {/* Screens, die man sonst erst mit einem Lied oder Raum erreicht. Fehlt im fertigen Spiel. */}
      {(import.meta.env.DEV || import.meta.env.RENDERER_VITE_BOT) && (
        <footer>
          Dev:
          <button onClick={() => void window.api.listSongs().then(([song]) => navigate('game', { ...demo, songId: song?.id ?? 'demo' }))}>
            {t('common.game')}
          </button>
          <button onClick={() => navigate('results', { ...demo, result })}>{t('common.results')}</button>
          <button onClick={() => navigate('lobby')}>{t('common.lobby')}</button>
          <button onClick={() => navigate('calibration')}>{t('common.calibration')}</button>
        </footer>
      )}
    </main>
  )
}
