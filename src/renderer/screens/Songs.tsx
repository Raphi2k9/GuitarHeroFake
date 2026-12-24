import type { ScreenProps } from '../navigation'
import { Placeholder } from '../ui/Placeholder'

export function Songs({ navigate }: ScreenProps<'songs'>) {
  return <Placeholder screen="songs" issue={13} navigate={navigate} />
}
