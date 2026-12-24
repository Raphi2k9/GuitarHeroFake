import { useState, type ComponentType } from 'react'
import type { Navigate, ScreenName, ScreenProps } from './navigation'
import { Calibration } from './screens/Calibration'
import { Game } from './screens/Game'
import { Lobby } from './screens/Lobby'
import { Online } from './screens/Online'
import { Practice } from './screens/Practice'
import { Results } from './screens/Results'
import { Settings } from './screens/Settings'
import { Songs } from './screens/Songs'
import { Title } from './screens/Title'

const SCREENS: { [K in ScreenName]: ComponentType<ScreenProps<K>> } = {
  title: Title, songs: Songs, game: Game, results: Results, settings: Settings,
  calibration: Calibration, practice: Practice, online: Online, lobby: Lobby,
}

export function App() {
  const [route, setRoute] = useState<{ screen: ScreenName; params?: unknown }>({ screen: 'title' })
  const navigate: Navigate = (screen, ...params) => setRoute({ screen, params: params[0] })
  // Navigate sorgt dafür, dass params zum Screen passt. Das kann TypeScript hier nicht mehr nachvollziehen.
  const Screen = SCREENS[route.screen] as ComponentType<{ params: unknown; navigate: Navigate }>
  return <Screen params={route.params} navigate={navigate} />
}
