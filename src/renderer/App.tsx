import { useEffect, useState, useSyncExternalStore, type ComponentType } from 'react'
import { getLanguage, onLanguageChange, setLanguage } from './i18n'
import type { Navigate, ScreenName, ScreenProps } from './navigation'
import { Calibration } from './screens/Calibration'
import { Game } from './screens/Game'
import { Lobby } from './screens/Lobby'
import { Match } from './screens/Match'
import { MatchResults } from './screens/MatchResults'
import { Online } from './screens/Online'
import { Practice } from './screens/Practice'
import { Results } from './screens/Results'
import { Settings } from './screens/Settings'
import { Songs } from './screens/Songs'
import { Title } from './screens/Title'
import { ErrorBoundary } from './ui/ErrorBoundary'
import { focusFirst, isBackKey, moveFocus } from './ui/keyboard'
import { Toaster } from './ui/Toast'

const SCREENS: { [K in ScreenName]: ComponentType<ScreenProps<K>> } = {
  title: Title, songs: Songs, game: Game, results: Results, settings: Settings,
  calibration: Calibration, practice: Practice, online: Online, lobby: Lobby,
  match: Match, matchResults: MatchResults,
}

/** Wohin Escape führt. In den Spielen fehlt der Eintrag, dort gehört Escape der Pause. */
const BACK: Partial<Record<ScreenName, 'title' | 'songs' | 'settings' | 'online' | 'lobby'>> = {
  songs: 'title', practice: 'title', online: 'title', settings: 'title',
  results: 'songs', calibration: 'settings', lobby: 'online', matchResults: 'lobby',
}

export function App() {
  const [route, setRoute] = useState<{ screen: ScreenName; params?: unknown }>({ screen: 'title' })
  const [ready, setReady] = useState(false)
  const language = useSyncExternalStore(onLanguageChange, getLanguage)
  const navigate: Navigate = (screen, ...params) => setRoute({ screen, params: params[0] })

  useEffect(() => {
    window.api.getSettings()
      .then((settings) => setLanguage(settings.language), console.error)
      .finally(() => setReady(true))
  }, [])
  useEffect(() => { document.documentElement.lang = language }, [language])
  useEffect(() => {
    focusFirst()
    const onKeyDown = (event: KeyboardEvent) => {
      const back = BACK[route.screen]
      if (back && isBackKey(event)) navigate(back)
      else moveFocus(event)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [route.screen, ready])

  if (!ready) return null // sonst blitzt kurz die falsche Sprache auf
  // Navigate sorgt dafür, dass params zum Screen passt. Das kann TypeScript hier nicht mehr nachvollziehen.
  const Screen = SCREENS[route.screen] as ComponentType<{ params: unknown; navigate: Navigate }>
  return (
    <>
      <ErrorBoundary key={route.screen} onBack={() => navigate('title')}>
        <Screen params={route.params} navigate={navigate} />
      </ErrorBoundary>
      <Toaster />
    </>
  )
}
