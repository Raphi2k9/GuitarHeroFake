import type { ScreenProps } from '../navigation'
import { Placeholder } from '../ui/Placeholder'

export function Practice({ navigate }: ScreenProps<'practice'>) {
  return <Placeholder screen="practice" issue={19} navigate={navigate} />
}
