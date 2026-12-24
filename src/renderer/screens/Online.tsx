import type { ScreenProps } from '../navigation'
import { Placeholder } from '../ui/Placeholder'

export function Online({ navigate }: ScreenProps<'online'>) {
  return <Placeholder screen="online" issue={22} navigate={navigate} />
}
