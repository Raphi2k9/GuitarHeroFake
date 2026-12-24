import type { ScreenProps } from '../navigation'
import { Placeholder } from '../ui/Placeholder'

export function Results({ navigate }: ScreenProps<'results'>) {
  return <Placeholder screen="results" issue={16} navigate={navigate} />
}
