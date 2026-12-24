import { t } from '../i18n'

const MAX_STARS = 5

export function Stars({ count }: { count: number }) {
  return (
    <span className="stars" role="img" aria-label={`${count} / ${MAX_STARS} ${t('results.stars')}`}>
      {'★'.repeat(count)}<span>{'★'.repeat(MAX_STARS - count)}</span>
    </span>
  )
}
