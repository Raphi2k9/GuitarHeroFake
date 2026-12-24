import type { ScreenProps } from '../navigation'
import { Placeholder } from '../ui/Placeholder'

export function Settings({ navigate }: ScreenProps<'settings'>) {
  return <Placeholder screen="settings" issue={14} navigate={navigate} />
}
