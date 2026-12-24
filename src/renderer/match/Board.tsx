import { useSyncExternalStore } from 'react'
import { getLanguage, t } from '../i18n'
import { standing, type Match } from './index'

/** Mitspieler und Spielstand neben der Notenbahn, in der Band alle zusammen mit der Bandpunktzahl. Eigene Komponente, damit neue Punkte nicht das ganze Spiel neu rendern. */
export function Board({ match }: { match: Match }) {
  const players = useSyncExternalStore(match.subscribe, () => match.players)
  const compare = standing(players, match.ownId)
  const number = new Intl.NumberFormat(getLanguage())
  return (
    <div className="match-board">
      {compare ? (
        <>
          <p>
            {compare.lead === 0 ? t('match.even')
              : <>{t(compare.lead > 0 ? 'match.leads' : 'match.behind')} <b>{number.format(Math.abs(compare.lead))}</b></>}
          </p>
          <div className="match-lead"><div style={{ width: `${compare.share * 100}%` }} /></div>
        </>
      ) : (
        <>
          <p className="hud-label">{t('match.band')}</p>
          <p className="match-band">{number.format(players.reduce((sum, { score }) => sum + score, 0))}</p>
        </>
      )}
      <ul>
        {players.filter(({ id }) => !compare || id !== match.ownId).map((player) => (
          <li key={player.id} className={player.left ? 'muted' : player.starPowerActive ? 'star-power' : ''}>
            <b>{player.name}</b>
            <b>{number.format(player.score)}</b>
            <span>
              {[!compare && t(`songs.${player.instrument}`), player.left ? t('match.left') : player.starPowerActive && t('match.starPower')]
                .filter(Boolean).join(' · ')}
            </span>
            <span>{!player.left && `${t('game.combo')} ${player.combo}`}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
