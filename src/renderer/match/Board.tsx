import { useSyncExternalStore } from 'react'
import { getLanguage, t } from '../i18n'
import { standing, teamScore, type Match, type MatchPlayer } from './index'

/** Mitspieler und Spielstand neben der Notenbahn. Eigene Komponente, damit neue Punkte nicht das ganze Spiel neu rendern.
 *  Band: Bandpunktzahl und alle Mitglieder. Teams: beide Summen, eigenes Team genau, Gegner in einer Zeile. */
export function Board({ match }: { match: Match }) {
  const players = useSyncExternalStore(match.subscribe, () => match.players)
  const compare = standing(players, match.ownId)
  const teams = match.mode === 'teams'
  const ownTeam = players.find(({ id }) => id === match.ownId)?.team
  const listed = players.filter(({ id }) => !compare || id !== match.ownId)
  const number = new Intl.NumberFormat(getLanguage())
  return (
    <div className="match-board">
      {compare ? (
        <>
          <p>
            {compare.lead === 0 ? t('match.even')
              : <>{t(compare.lead > 0 ? 'match.leads' : 'match.behind')} <b>{number.format(Math.abs(compare.lead))}</b></>}
          </p>
          {teams && (
            <div className="match-teams">
              {[0, 1].map((team) => (
                <p key={team} className={`team${team}`}>
                  {t(`lobby.team${team}`)}{team === ownTeam && ` (${t('match.you')})`} <b>{number.format(teamScore(players, team))}</b>
                </p>
              ))}
            </div>
          )}
          {/* Links ist Pink: im Duell man selbst, sonst immer Team Pink. */}
          <div className="match-lead"><div style={{ width: `${(teams && ownTeam === 1 ? 1 - compare.share : compare.share) * 100}%` }} /></div>
        </>
      ) : (
        <>
          <p className="hud-label">{t('match.band')}</p>
          <p className="match-band">{number.format(teamScore(players, 0))}</p>
        </>
      )}
      <ul>
        {teams ? (
          <>
            {listed.filter(({ team }) => team === ownTeam).map((player) => <Member key={player.id} player={player} instrument className="teammate" />)}
            {listed.filter(({ team }) => team !== ownTeam).map((player) => (
              <li key={player.id} className={`opponent ${player.left ? 'muted' : ''}`}>
                <span>{player.name}{player.left && ` · ${t('match.left')}`}</span>
                <span>{number.format(player.score)}</span>
              </li>
            ))}
          </>
        ) : listed.map((player) => <Member key={player.id} player={player} instrument={!compare} />)}
      </ul>
    </div>
  )
}

function Member({ player, instrument, className = '' }: { player: MatchPlayer; instrument: boolean; className?: string }) {
  return (
    <li className={`${className} ${player.left ? 'muted' : player.starPowerActive ? 'star-power' : ''}`}>
      <b>{player.name}</b>
      <b>{player.score.toLocaleString(getLanguage())}</b>
      <span>
        {[instrument && t(`songs.${player.instrument}`), player.left ? t('match.left') : player.starPowerActive && t('match.starPower')]
          .filter(Boolean).join(' · ')}
      </span>
      <span>{!player.left && `${t('game.combo')} ${player.combo}`}</span>
    </li>
  )
}
