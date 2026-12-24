import type { ScreenProps } from '../navigation'
import { Placeholder } from '../ui/Placeholder'

export function Calibration({ navigate }: ScreenProps<'calibration'>) {
  return <Placeholder screen="calibration" issue={17} navigate={navigate} />
}
