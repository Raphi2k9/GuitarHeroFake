import { GameView } from '../game/GameView'
import type { ScreenProps } from '../navigation'

export function Game({ params, navigate }: ScreenProps<'game'>) {
  return (
    <GameView
      choice={params}
      onEnd={(result) => navigate('results', { ...params, result })}
      onQuit={() => navigate('songs')}
    />
  )
}
