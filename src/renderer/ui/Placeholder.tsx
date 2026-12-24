import { t } from '../i18n'
import type { Navigate, ScreenName } from '../navigation'

/** Übergangsinhalt, bis der jeweilige Screen gebaut ist. */
export function Placeholder({ screen, issue, navigate }: { screen: ScreenName; issue: number; navigate: Navigate }) {
  return (
    <main>
      <h1>{t(`common.${screen}`)}</h1>
      <p>{t('common.placeholder')} #{issue}</p>
      <button autoFocus onClick={() => navigate('title')}>{t('common.back')}</button>
    </main>
  )
}
