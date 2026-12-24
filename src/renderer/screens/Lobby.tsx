import type { ScreenProps } from '../navigation'
import { Placeholder } from '../ui/Placeholder'

export function Lobby({ navigate }: ScreenProps<'lobby'>) {
  return <Placeholder screen="lobby" issue={22} navigate={navigate} />
}
