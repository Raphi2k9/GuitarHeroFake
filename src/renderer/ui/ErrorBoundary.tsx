import { Component, type ReactNode } from 'react'
import { t } from '../i18n'
import { Button } from './Button'
import { Panel } from './Panel'

/** Fängt Fehler beim Rendern eines Screens ab. */
export class ErrorBoundary extends Component<{ onBack: () => void; children: ReactNode }, { error: unknown }> {
  override state = { error: null }
  static getDerivedStateFromError(error: unknown) { return { error: error ?? new Error('unknown') } }

  override render() {
    const { error } = this.state
    if (error === null) return this.props.children
    const back = () => {
      this.setState({ error: null })
      this.props.onBack()
    }
    return (
      <main className="screen">
        <Panel title={t('common.error')}>
          <p className="muted">{String(error)}</p>
          <Button primary autoFocus onClick={back}>{t('common.backToTitle')}</Button>
        </Panel>
      </main>
    )
  }
}
