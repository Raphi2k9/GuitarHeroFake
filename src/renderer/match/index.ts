// Eine Online-Runde aus Sicht dieses PCs, ohne React. Kennt beliebig viele Mitspieler, alle Modi benutzen sie.
import type { ErrorCode, GameMode, PlayerScore, PlayerState, ServerMessage } from '../../shared/protocol'
import type { EngineState, GameResult } from '../../shared/types'
import type { NetClient, NetProblem } from '../net'

export type MatchResults = Extract<ServerMessage, { type: 'results' }>
export interface MatchPlayer extends Omit<PlayerState, 'ready' | 'hasSong'>, PlayerScore {
  /** Hat den Raum mitten in der Runde verlassen. Die Punkte bleiben stehen. */
  left: boolean
}
export interface MatchEvents {
  onLeave(player: MatchPlayer): void
  onLost(problem: NetProblem | null): void
  onError(code: ErrorCode): void
  onResults(results: MatchResults): void
}
export interface Match {
  readonly ownId: string
  readonly mode: GameMode
  /** Bei jeder Änderung ein neues Array, höchstens so oft, wie der Server Punkte schickt. */
  readonly players: readonly MatchPlayer[]
  /** Die Startzeit steht fest. Ab dann läuft das Lied auch ohne Server zu Ende. */
  readonly started: boolean
  subscribe(changed: () => void): () => void
  /** Hört auf den Server, bis man die zurückgegebene Funktion aufruft. */
  listen(events: MatchEvents): () => void
  /** Meldet „geladen“ und liefert den gemeinsamen Beginn des Lieds als performance.now()-Zeit. */
  loaded(): Promise<number>
  /** Darf in jedem Bild kommen. */
  update(state: Readonly<EngineState>): void
  finish(result: GameResult): void
}

const liveOf = ({ score, combo, multiplier, starPowerActive }: Omit<PlayerScore, 'id'>) =>
  ({ score, combo, multiplier, starPowerActive })

/** Beginnt mit den Spielern, die gerade im Raum sind. */
export function createMatch(net: NetClient): Match {
  const ownId = net.playerId
  const mode = net.room?.mode ?? 'duel'
  const listeners = new Set<() => void>()
  let players: readonly MatchPlayer[] = (net.room?.players ?? []).map(({ id, name, instrument, difficulty, team }) =>
    ({ id, name, instrument, difficulty, team, score: 0, combo: 0, multiplier: 1, starPowerActive: false, left: false }))
  let own: Readonly<EngineState> | null = null
  let started = false
  let start: (perfMs: number) => void = () => {}

  function change(next: (player: MatchPlayer) => MatchPlayer): void {
    players = players.map(next)
    for (const listener of listeners) listener()
  }

  return {
    ownId,
    mode,
    get players() { return players },
    get started() { return started },
    subscribe(changed) {
      listeners.add(changed)
      return () => { listeners.delete(changed) }
    },
    listen(events) {
      const stops = [
        net.on('startAt', ({ serverMs }) => {
          started = true
          start(net.serverToPerf(serverMs))
        }),
        net.on('scores', (message) => change((player) => {
          // Die eigenen Punkte kennt dieser PC genauer als der Server.
          const live = player.id === ownId && own ? own : message.players.find(({ id }) => id === player.id)
          return live ? { ...player, ...liveOf(live) } : player
        })),
        net.on('room', (room) => {
          const gone = players.filter(({ id, left }) => !left && !room.players.some((other) => other.id === id))
          if (gone.length === 0) return
          change((player) => (gone.includes(player) ? { ...player, left: true } : player))
          for (const player of gone) events.onLeave(player)
        }),
        net.on('results', events.onResults),
        net.on('error', ({ code }) => events.onError(code)),
        net.onStatus((status, problem) => { if (status === 'disconnected') events.onLost(problem) }),
      ]
      return () => stops.forEach((stop) => stop())
    },
    loaded: () => new Promise((resolve) => {
      start = resolve
      net.send({ type: 'loaded' })
    }),
    update(state) {
      own = state
      net.send({ type: 'score', ...liveOf(state) })
    },
    finish: (result) => net.send({ type: 'finished', result }),
  }
}

export const teamScore = (players: readonly MatchPlayer[], team: number): number =>
  players.reduce((sum, player) => (player.team === team ? sum + player.score : sum), 0)

/** Vergleich der beiden Teams aus Sicht des eigenen, im Duell ist jeder sein eigenes Team. null = kein Gegner (Band). */
export function standing(players: readonly MatchPlayer[], ownId: string): { lead: number; share: number } | null {
  const team = players.find(({ id }) => id === ownId)?.team
  if (players.every((player) => player.team === team)) return null
  const ours = teamScore(players, team!)
  const theirs = teamScore(players, 1 - team!)
  return { lead: ours - theirs, share: ours + theirs > 0 ? ours / (ours + theirs) : 0.5 }
}

/** Sterne der Band: Durchschnitt aller, die zu Ende gespielt haben, abgerundet. Wer aussteigt, hat keine Sterne. */
export function bandStars({ players }: MatchResults): number {
  const stars = players.flatMap(({ result }) => (result ? [result.stars] : []))
  return stars.length > 0 ? Math.floor(stars.reduce((sum, count) => sum + count, 0) / stars.length) : 0
}

/** Die beste Einzelleistung, bei Gleichstand mehrere. Wer ausgestiegen ist, zählt nicht. */
export function bestPlayers({ players }: MatchResults): MatchResults['players'] {
  const finished = players.filter(({ result }) => result)
  const best = Math.max(...finished.map(({ score }) => score))
  return finished.filter(({ score }) => score === best && score > 0)
}

/** null = kein Gegner (Band) */
export function outcome({ winner, players }: MatchResults, ownId: string): 'won' | 'lost' | 'draw' | null {
  if (winner === null || winner === 'draw') return winner
  return players.find(({ id }) => id === ownId)?.team === winner ? 'won' : 'lost'
}
