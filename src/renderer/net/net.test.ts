import { once } from 'node:events'
import { connect as connectTcp, createServer } from 'node:net'
import type { AddressInfo, Server, Socket } from 'node:net'
import { afterEach, expect, test, vi } from 'vitest'
import { WebSocketServer } from 'ws'
import { ERROR_CODES, PROTOCOL_VERSION } from '../../shared/protocol'
import type { ServerMessage } from '../../shared/protocol'
import { serverNow } from '../../server/rooms'
import { startServer } from '../../server/server'
import type { ServerOptions } from '../../server/server'
import { t } from '../i18n'
import { createServerClock, PINGS_PER_SYNC } from './clock'
import { createNetClient, NetError, problemText } from './index'
import type { NetClient, NetProblem } from './index'

const cleanups: (() => unknown)[] = []
afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) await cleanup() })

async function serve(options: ServerOptions = {}): Promise<string> {
  const server = await startServer({ port: 0, startDelayMs: 200, ...options })
  cleanups.push(() => server.close())
  return `ws://127.0.0.1:${server.port}`
}
function client(options?: Parameters<typeof createNetClient>[0]): NetClient {
  const net = createNetClient(options)
  cleanups.push(() => net.close())
  return net
}
async function connected(url: string, options?: Parameters<typeof createNetClient>[0]): Promise<NetClient> {
  const net = client(options)
  await net.connect(url, 'Test')
  return net
}
const next = <T extends ServerMessage['type']>(net: NetClient, type: T) =>
  new Promise<Extract<ServerMessage, { type: T }>>((resolve) => { const stop = net.on(type, (message) => { stop(); resolve(message) }) })
const problemOf = (attempt: Promise<void>): Promise<NetProblem> =>
  attempt.then(() => { throw new Error('Verbindung stand unerwartet') }, (error: NetError) => error.problem)

async function listen(server: Server): Promise<string> {
  const sockets = new Set<Socket>()
  server.on('connection', (socket) => { sockets.add(socket); socket.on('error', () => {}) })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  cleanups.push(() => { sockets.forEach((socket) => socket.destroy()); server.close() })
  return `ws://127.0.0.1:${(server.address() as AddressInfo).port}`
}

/** Leitung mit Verzögerung in beide Richtungen, Reihenfolge bleibt erhalten. */
function slowLine(url: string, delayMs: () => number): Promise<string> {
  return listen(createServer((near) => {
    const far = connectTcp(Number(new URL(url).port), '127.0.0.1')
    far.on('error', () => {})
    cleanups.push(() => far.destroy())
    for (const [from, to] of [[near, far], [far, near]] as const) {
      let dueMs = 0
      from.on('data', (data) => {
        dueMs = Math.max(dueMs, performance.now() + delayMs())
        setTimeout(() => to.write(data), dueMs - performance.now())
      })
      from.on('close', () => to.destroy())
    }
  }))
}

// --- Verbinden ---

test('verbindet, sendet und empfängt', async () => {
  const net = client()
  const seen: unknown[] = []
  net.onStatus((status, problem) => seen.push([status, problem]))
  await net.connect(await serve(), 'Alex')
  expect(net.status).toBe('connected')
  const room = next(net, 'room')
  net.send({ type: 'createRoom', mode: 'duel' })
  expect((await room).players).toMatchObject([{ id: net.playerId, name: 'Alex' }])
  expect(net.room).toEqual(await room)
  net.send({ type: 'leaveRoom' })
  expect(net.room).toBeNull()
  net.close()
  expect(seen).toEqual([['connecting', null], ['connected', null], ['disconnected', null]])
})

test('abgemeldete Listener bekommen nichts mehr', async () => {
  const net = await connected(await serve())
  const listener = vi.fn()
  net.on('room', listener)()
  const room = next(net, 'room')
  net.send({ type: 'createRoom', mode: 'duel' })
  await room
  expect(listener).not.toHaveBeenCalled()
})

test.each(['', 'localhost:8080', 'http://localhost:8080', 'ws://'])('falsche Adresse „%s“ wird sofort gemeldet', async (url) => {
  const net = client()
  expect(await problemOf(net.connect(url, 'Test'))).toBe('BAD_ADDRESS')
  expect(net.status).toBe('disconnected')
})

test('Server nicht erreichbar', async () => {
  const server = await startServer({ port: 0 })
  await server.close()
  expect(await problemOf(client().connect(`ws://127.0.0.1:${server.port}`, 'Test'))).toBe('UNREACHABLE')
})

test('Gegenstelle antwortet nie: Abbruch nach der Wartezeit', async () => {
  const net = client({ timeoutMs: 300 })
  expect(await problemOf(net.connect(await listen(createServer()), 'Test'))).toBe('UNREACHABLE')
  expect(net.status).toBe('disconnected')
})

/** Server, der jede Nachricht so beantwortet, wie der Test es will. */
async function fakeServer(answer: (type: string) => { reply?: unknown; close?: boolean }): Promise<string> {
  const sockets = new WebSocketServer({ port: 0, host: '127.0.0.1' })
  await once(sockets, 'listening')
  cleanups.push(() => { sockets.clients.forEach((socket) => socket.terminate()); sockets.close() })
  sockets.on('connection', (socket) => socket.on('message', (data) => {
    const { reply, close } = answer(JSON.parse(data.toString()).type)
    if (reply !== undefined) socket.send(typeof reply === 'string' ? reply : JSON.stringify(reply))
    if (close) socket.close(1008)
  }))
  return `ws://127.0.0.1:${(sockets.address() as AddressInfo).port}`
}

test('falsche Version', async () => {
  const url = await fakeServer((type) => (type === 'hello' ? { reply: { type: 'error', code: 'VERSION_MISMATCH' }, close: true } : {}))
  expect(await problemOf(client().connect(url, 'Test'))).toBe('VERSION_MISMATCH')
})

test('ungültige Nachrichten werden verworfen', async () => {
  let count = 0
  const url = await fakeServer((type) => {
    if (type === 'hello') return { reply: { type: 'welcome', playerId: 'x', protocol: PROTOCOL_VERSION } }
    if (type === 'ping') return {}
    return { reply: ['kein JSON', { type: 'room', code: 5 }, { type: 'unbekannt' }, { type: 'load' }][count++] }
  })
  const net = await connected(url)
  const room = vi.fn()
  net.on('room', room)
  const load = next(net, 'load')
  for (let i = 0; i < 4; i++) net.send({ type: 'start' })
  await load
  expect(room).not.toHaveBeenCalled()
  expect(net.status).toBe('connected')
})

// --- Abbruch ---

test('Server verschwindet: Zustand getrennt mit Grund', async () => {
  const server = await startServer({ port: 0 })
  const net = await connected(`ws://127.0.0.1:${server.port}`)
  const lost = new Promise((resolve) => net.onStatus((status, problem) => resolve([status, problem])))
  await server.close()
  expect(await lost).toEqual(['disconnected', 'CONNECTION_LOST'])
  net.send({ type: 'leaveRoom' }) // darf nicht werfen
})

test('tote Leitung ohne Abmeldung fällt beim nächsten Abgleich auf', async () => {
  const url = await fakeServer((type) => (type === 'hello' ? { reply: { type: 'welcome', playerId: 'x', protocol: PROTOCOL_VERSION } } : {}))
  const net = client({ syncIntervalMs: 100 })
  const lost = new Promise((resolve) => net.onStatus((status, problem) => { if (status === 'disconnected') resolve(problem) }))
  await net.connect(url, 'Test')
  expect(await lost).toBe('CONNECTION_LOST')
})

test('neu verbinden ersetzt die alte Verbindung', async () => {
  const url = await serve()
  const net = await connected(url)
  const firstId = net.playerId
  await net.connect(url, 'Test')
  expect(net.status).toBe('connected')
  expect(net.playerId).not.toBe(firstId)
})

// --- Uhr ---

test('die Messung mit der kürzesten Laufzeit gewinnt, Auffrischen wirkt erst nach der ganzen Runde', () => {
  const clock = createServerClock()
  expect(clock.toPerf(0)).toBeNull()
  clock.startRound()
  clock.pong(0, 1100, 100)  // Mitte 50 → Vorsprung 1050
  clock.pong(200, 1210, 220) // Mitte 210 → Vorsprung 1000
  clock.pong(300, 1500, 500) // Mitte 400 → Vorsprung 1100
  expect(clock.toPerf(5000)).toBe(4000)
  for (let i = 3; i < PINGS_PER_SYNC; i++) clock.pong(600, 1700, 700)

  clock.startRound()
  for (let i = 1; i < PINGS_PER_SYNC; i++) clock.pong(1000, 2015, 1010) // Vorsprung 1010
  expect(clock.toPerf(5000)).toBe(4000)
  clock.pong(1000, 2100, 1100)
  expect(clock.toPerf(5000)).toBe(3990)
})

test('zwei Clients mit 20 und 150 ms Verzögerung starten höchstens 20 ms auseinander', async () => {
  const url = await serve({ startDelayMs: 2500 })
  // Dazu Ausreißer: nur jede vierte Nachricht kommt ohne zusätzliche Wartezeit durch.
  const line = (delayMs: number) => {
    let count = 0
    return slowLine(url, () => delayMs + [0, 15, 40, 25][count++ % 4]!)
  }
  const [near, far] = await Promise.all([connected(await line(20)), connected(await line(150))])
  const song = { songId: 'x', title: 'x', artist: 'x', durationMs: 1000 }
  const room = next(near!, 'room')
  near!.send({ type: 'createRoom', mode: 'duel' })
  const { code } = await room
  const joined = next(far!, 'room')
  far!.send({ type: 'joinRoom', code })
  await joined
  const songChosen = next(far!, 'room')
  near!.send({ type: 'selectSong', ...song })
  await songChosen
  const starts = [near!, far!].map(async (net) => {
    net.on('load', () => net.send({ type: 'loaded' }))
    const startAt = next(net, 'startAt')
    net.send({ type: 'songStatus', has: true })
    net.send({ type: 'setReady', ready: true })
    const { serverMs } = await startAt
    return { net, serverMs }
  })
  near!.on('room', ({ phase, players }) => {
    if (phase === 'lobby' && players.length === 2 && players.every((player) => player.ready)) near!.send({ type: 'start' })
  })
  const [a, b] = await Promise.all(starts)
  expect(a!.serverMs).toBe(b!.serverMs)
  // Beide Clients laufen im selben Prozess wie der Server, deshalb ist auch der wahre Zeitpunkt bekannt.
  const truth = a!.serverMs - (serverNow() - performance.now())
  const times = [a!, b!].map(({ net, serverMs }) => net.serverToPerf(serverMs))
  expect(Math.abs(times[0]! - times[1]!)).toBeLessThanOrEqual(20)
  for (const time of times) expect(Math.abs(time - truth)).toBeLessThanOrEqual(20)
}, 15_000)

// --- Punktestand ---

test('score: höchstens 5× pro Sekunde, der letzte Stand kommt immer an, auch vor `finished`', async () => {
  const received: { type: string; score?: number; atMs: number }[] = []
  const sockets = new WebSocketServer({ port: 0, host: '127.0.0.1' })
  await once(sockets, 'listening')
  cleanups.push(() => { sockets.clients.forEach((socket) => socket.terminate()); sockets.close() })
  sockets.on('connection', (socket) => socket.on('message', (data) => {
    const message = JSON.parse(data.toString())
    if (message.type === 'hello') socket.send(JSON.stringify({ type: 'welcome', playerId: 'x', protocol: PROTOCOL_VERSION }))
    else if (message.type !== 'ping') received.push({ ...message, atMs: performance.now() })
  }))
  const net = await connected(`ws://127.0.0.1:${(sockets.address() as AddressInfo).port}`)
  const score = (value: number) => net.send({ type: 'score', score: value, combo: 0, multiplier: 1, starPowerActive: false })

  const startMs = performance.now()
  let last = 0
  while (performance.now() - startMs < 1000) {
    score(++last)
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  await vi.waitFor(() => expect(received.at(-1)!.score).toBe(last))
  expect(received[0]!.score).toBe(1)
  expect(received.length).toBeGreaterThanOrEqual(4)
  expect(received.length).toBeLessThanOrEqual(7) // sofort, dann alle 200 ms, dann der letzte Stand

  score(last + 1)
  score(last + 2)
  net.send({ type: 'leaveRoom' })
  await vi.waitFor(() => expect(received.at(-1)!.type).toBe('leaveRoom'))
  expect(received.at(-2)!.score).toBe(last + 2)
})

// --- Texte ---

test('jedes Problem hat einen eigenen Text', () => {
  const problems: NetProblem[] = [...ERROR_CODES, 'BAD_ADDRESS', 'UNREACHABLE', 'CONNECTION_LOST']
  for (const problem of problems) expect(problemText(problem), problem).not.toBe(`net.${problem}`)
  expect(new Set(problems.map(problemText)).size).toBe(problems.length)
  expect(t('net.ROOM_FULL')).toBe('Der Raum ist voll.')
})
