import type { ScreenProps } from '../navigation'
import { Placeholder } from '../ui/Placeholder'

export function Game({ navigate }: ScreenProps<'game'>) {
  return <Placeholder screen="game" issue={15} navigate={navigate} />
}
