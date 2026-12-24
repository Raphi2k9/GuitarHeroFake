import { afterEach, expect, test, vi } from 'vitest'
import type { GameMode } from '../../shared/protocol'
import type { EngineState, GameResult } from '../../shared/types'
import { startServer, type ServerOptions } from '../../server/server'
import { createNetClient, type NetClient } from '../net'
import { bandStars, bestPlayers, createMatch, outcome, standing, teamScore, type Match, type MatchPlayer, type MatchResults } from './index'

const cleanups: (() => unknown)[] = []
afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) await cleanup() })

const song = { songId: 'abc', title: 'Metronom', artist: 'Test', durationMs: 1000 }
const state = (score: number): EngineState =>
  ({ score, combo: 3, maxCombo: 3, multiplier: 2, hits: 3, misses: 0, starPower: 0.5, starPowerActive: true })
const result = (score: number, stars = 3): GameResult => ({ score, stars, hits: 3, misses: 0, maxCombo: 3, accuracy: 1, fullCombo: true })

interface Seat { net: NetClient; match: Match; events: { [K in 'onLeave' | 'onLost' | 'onError' | 'onResults']: ReturnType<typeof vi.fn> } }

/** Bringt alle bis zum Laden, über einen echten Server. */
async function play(mode: GameMode, names: string[], options: ServerOptions = {}) {
  const server = await startServer({ port: 0, startDelayMs: 50, scoreIntervalMs: 20, ...options })
  cleanups.push(() => server.close())
  const nets = names.map(() => createNetClient())
  let code = ''
  for (const [i, net] of nets.entries()) {
    cleanups.push(() => net.close())
    await net.connect(`ws://127.0.0.1:${server.port}`, names[i]!)
    net.send(i === 0 ? { type: 'createRoom', mode } : { type: 'joinRoom', code })
    await vi.waitFor(() => expect(net.room?.players).toHaveLength(i + 1))
    code = net.room!.code
  }
  const load = Promise.all(nets.map((net) => new Promise<void>((resolve) => { net.on('load', () => resolve()) })))
  const host = nets[0]!
  host.send({ type: 'selectSong', ...song })
  await vi.waitFor(() => expect(nets.every(({ room }) => room?.song)).toBe(true))
  for (const net of nets) {
    net.send({ type: 'songStatus', has: true })
    net.send({ type: 'setReady', ready: true })
  }
  await vi.waitFor(() => expect(host.room!.players.every(({ ready, hasSong }) => ready && hasSong)).toBe(true))
  host.send({ type: 'start' })
  await load
  const seats = nets.map((net): Seat => {
    const match = createMatch(net)
    const events = { onLeave: vi.fn(), onLost: vi.fn(), onError: vi.fn(), onResults: vi.fn() }
    cleanups.push(match.listen(events))
    return { net, match, events }
  })
  return { server, seats }
}
const player = ({ match }: Seat, name: string) => match.players.find((other) => other.name === name)

test('Duell: gemeinsamer Start, Punkte des Gegners, beide bekommen dasselbe Ergebnis', async () => {
  const { seats } = await play('duel', ['Alex', 'Kim'])
  const [alex, kim] = seats as [Seat, Seat]
  const starts = await Promise.all(seats.map(({ match }) => match.loaded()))
  expect(Math.abs(starts[0]! - starts[1]!)).toBeLessThan(20)
  expect(seats.every(({ match }) => match.started)).toBe(true)

  alex.match.update(state(300))
  kim.match.update(state(100))
  await vi.waitFor(() => expect(player(kim, 'Alex')).toMatchObject({ score: 300, combo: 3, multiplier: 2, starPowerActive: true }))
  expect(standing(kim.match.players, kim.match.ownId)).toEqual({ lead: -200, share: 0.25 })

  alex.match.finish(result(500))
  await vi.waitFor(() => expect(player(kim, 'Alex')?.score).toBe(500))
  expect(alex.events.onResults).not.toHaveBeenCalled()
  kim.match.finish(result(400))
  await vi.waitFor(() => seats.forEach(({ events }) => expect(events.onResults).toHaveBeenCalledOnce()))
  const [forAlex, forKim] = seats.map(({ events }) => events.onResults.mock.lastCall![0] as MatchResults)
  expect(forAlex).toEqual(forKim)
  expect(outcome(forAlex!, alex.match.ownId)).toBe('won')
  expect(outcome(forKim!, kim.match.ownId)).toBe('lost')
})

test('steigt der Gegner aus, bleiben seine Punkte stehen und man gewinnt auch mit weniger', async () => {
  const { seats } = await play('duel', ['Alex', 'Kim'])
  const [alex, kim] = seats as [Seat, Seat]
  await Promise.all(seats.map(({ match }) => match.loaded()))
  kim.match.update(state(900))
  await vi.waitFor(() => expect(player(alex, 'Kim')?.score).toBe(900))
  kim.net.close()
  await vi.waitFor(() => expect(alex.events.onLeave).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'Kim' })))
  alex.match.finish(result(10))
  await vi.waitFor(() => expect(alex.events.onResults).toHaveBeenCalled())
  expect(player(alex, 'Kim')).toMatchObject({ score: 900, left: true })
  expect(outcome(alex.events.onResults.mock.lastCall![0] as MatchResults, alex.match.ownId)).toBe('won')
})

test('Server-Ausfall mitten im Lied: wird einmal gemeldet, weiterspielen geht', async () => {
  const { server, seats } = await play('duel', ['Alex', 'Kim'])
  await Promise.all(seats.map(({ match }) => match.loaded()))
  await server.close()
  for (const { match, events } of seats) {
    await vi.waitFor(() => expect(events.onLost).toHaveBeenCalledExactlyOnceWith('CONNECTION_LOST'))
    match.update(state(5))
    match.finish(result(5))
    expect(match.players).toHaveLength(2)
  }
})

test('drei in der Band: kein Gegner, alle sehen alle', async () => {
  const { seats } = await play('band', ['Alex', 'Kim', 'Lee'])
  await Promise.all(seats.map(({ match }) => match.loaded()))
  seats.forEach(({ match }, i) => match.update(state((i + 1) * 100)))
  for (const { match, events } of seats) {
    await vi.waitFor(() => expect(match.players.map(({ score }) => score)).toEqual([100, 200, 300]))
    expect(standing(match.players, match.ownId)).toBeNull()
    expect(events.onLeave).not.toHaveBeenCalled()
  }
  seats.forEach(({ match }, i) => match.finish(result((i + 1) * 1000, i + 3)))
  await vi.waitFor(() => seats.forEach(({ events }) => expect(events.onResults).toHaveBeenCalledOnce()))
  for (const { match, events } of seats) {
    const results = events.onResults.mock.lastCall![0] as MatchResults
    expect(results.teams).toEqual([{ team: 0, score: 6000 }])
    expect(outcome(results, match.ownId)).toBeNull()
    expect(bandStars(results)).toBe(4)
  }
})

test('steigt ein Bandmitglied aus, zählen seine Punkte weiter, seine Sterne nicht', async () => {
  const { seats } = await play('band', ['Alex', 'Kim', 'Lee'])
  const [alex, kim, lee] = seats as [Seat, Seat, Seat]
  await Promise.all(seats.map(({ match }) => match.loaded()))
  lee.match.update(state(700))
  await vi.waitFor(() => expect(player(alex, 'Lee')?.score).toBe(700))
  lee.net.close()
  await vi.waitFor(() => expect(player(alex, 'Lee')).toMatchObject({ score: 700, left: true }))
  alex.match.finish(result(1000, 5))
  kim.match.finish(result(2000, 4))
  await vi.waitFor(() => expect(kim.events.onResults).toHaveBeenCalled())
  const results = kim.events.onResults.mock.lastCall![0] as MatchResults
  expect(results.teams).toEqual([{ team: 0, score: 3700 }])
  expect(bandStars(results)).toBe(4) // 4,5 abgerundet
})

test('Band allein', async () => {
  const { seats } = await play('band', ['Alex'])
  await seats[0]!.match.loaded()
  seats[0]!.match.finish(result(50))
  await vi.waitFor(() => expect(seats[0]!.events.onResults).toHaveBeenCalledWith(expect.objectContaining({ winner: null, teams: [{ team: 0, score: 50 }] })))
})

test('3 gegen 3: überall dieselben Teamsummen, Unentschieden trotz verschiedener Einzelpunkte', async () => {
  const { seats } = await play('teams', ['A', 'B', 'C', 'D', 'E', 'F'])
  await Promise.all(seats.map(({ match }) => match.loaded()))
  const teamOf = ({ match }: Seat) => match.players.find(({ id }) => id === match.ownId)!.team
  const scores: number[] = []
  for (const team of [0, 1]) seats.filter((seat) => teamOf(seat) === team).forEach((seat, i) => { scores[seats.indexOf(seat)] = team === 0 ? 200 : [100, 200, 300][i]! })
  seats.forEach(({ match }, i) => match.update(state(scores[i]!)))
  for (const { match } of seats) {
    expect(match.mode).toBe('teams')
    await vi.waitFor(() => expect([0, 1].map((team) => teamScore(match.players, team))).toEqual([600, 600]))
    expect(standing(match.players, match.ownId)).toEqual({ lead: 0, share: 0.5 })
  }
  seats.forEach(({ match }, i) => match.finish(result(scores[i]!)))
  await vi.waitFor(() => seats.forEach(({ events }) => expect(events.onResults).toHaveBeenCalledOnce()))
  for (const { match, events } of seats) {
    const results = events.onResults.mock.lastCall![0] as MatchResults
    expect(results.teams).toEqual([{ team: 0, score: 600 }, { team: 1, score: 600 }])
    expect(outcome(results, match.ownId)).toBe('draw')
    expect(bestPlayers(results).map(({ score }) => score)).toEqual([300])
  }
})

test('2 gegen 2: Punkte eines Aussteigers zählen fürs Team, für die beste Einzelleistung nicht', async () => {
  const { seats } = await play('teams', ['A', 'B', 'C', 'D'])
  await Promise.all(seats.map(({ match }) => match.loaded()))
  const [a, b, c, d] = seats as [Seat, Seat, Seat, Seat] // abwechselnd verteilt: A und C gegen B und D
  a.match.update(state(900))
  await vi.waitFor(() => expect(player(c, 'A')?.score).toBe(900))
  a.net.close()
  await vi.waitFor(() => expect(player(c, 'A')?.left).toBe(true))
  c.match.finish(result(200))
  for (const seat of [b, d]) seat.match.finish(result(500))
  await vi.waitFor(() => expect(c.events.onResults).toHaveBeenCalled())
  const results = c.events.onResults.mock.lastCall![0] as MatchResults
  expect(results.teams).toEqual([{ team: 0, score: 1100 }, { team: 1, score: 1000 }])
  expect(outcome(results, c.match.ownId)).toBe('won')
  expect(bestPlayers(results).map(({ name }) => name).sort()).toEqual(['B', 'D'])
})

test('Spielstand zählt ganze Teams, ohne Punkte steht es gleich', () => {
  const of = (id: string, team: 0 | 1, score: number): MatchPlayer =>
    ({ id, name: id, team, score, instrument: 'guitar', difficulty: 'easy', combo: 0, multiplier: 1, starPowerActive: false, left: false })
  const players = [of('a', 0, 100), of('b', 1, 250), of('c', 0, 200), of('d', 1, 50)]
  expect(standing(players, 'a')).toEqual({ lead: 0, share: 0.5 })
  expect(standing([of('a', 0, 0), of('b', 1, 0)], 'b')).toEqual({ lead: 0, share: 0.5 })
  expect(standing([of('a', 0, 100), of('b', 1, 300)], 'b')).toEqual({ lead: 200, share: 0.75 })
})
