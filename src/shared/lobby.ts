// Startregeln der Räume. Der Server entscheidet damit, die Lobby zeigt damit den Grund an.
import type { ErrorCode, RoomState } from './protocol.ts'

/** Warum das Lied noch nicht starten kann, undefined = es kann losgehen. */
export function startProblem({ mode, song, players }: Pick<RoomState, 'mode' | 'song' | 'players'>): ErrorCode | undefined {
  const inTeam = (team: number) => players.filter((player) => player.team === team).length
  if (!song) return 'NO_SONG'
  if (mode !== 'band' && inTeam(0) !== inTeam(1)) return mode === 'duel' ? 'NOT_ENOUGH_PLAYERS' : 'TEAMS_UNEVEN'
  if (new Set(players.map((player) => `${player.team} ${player.instrument}`)).size < players.length) return 'INSTRUMENT_TAKEN'
  if (!players.every((player) => player.hasSong)) return 'SONG_MISSING'
  if (!players.every((player) => player.ready)) return 'NOT_READY'
}
