// Platzhalter mit Links zu allen Screens, wird in #8 ersetzt.
import { t } from '../i18n'
import type { ScreenProps } from '../navigation'

const demo = { songId: 'demo', instrument: 'guitar', difficulty: 'easy' } as const
const result = { score: 0, stars: 0, hits: 0, misses: 0, maxCombo: 0, accuracy: 0, fullCombo: false }

export function Title({ navigate }: ScreenProps<'title'>) {
  return (
    <main>
      <h1>{t('common.title')}</h1>
      {(['songs', 'practice', 'online', 'lobby', 'settings', 'calibration'] as const).map((screen) => (
        <button key={screen} onClick={() => navigate(screen)}>{t(`common.${screen}`)}</button>
      ))}
      <button onClick={() => navigate('game', demo)}>{t('common.game')}</button>
      <button onClick={() => navigate('results', { ...demo, result })}>{t('common.results')}</button>
    </main>
  )
}
