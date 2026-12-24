import { afterEach, expect, test } from 'vitest'
import WebSocket from 'ws'
import type { ClientOptions } from 'ws'
import {
  MAX_MESSAGE_BYTES, PROTOCOL_VERSION, ROOM_CODE_ALPHABET, serverMessageSchema,
} from '../shared/protocol.ts'
import type { ClientMessage, ErrorCode, GameMode, RoomState, ServerMessage } from '../shared/protocol.ts'
import type { GameResult } from '../shared/types.ts'
import { cleanText, createRooms, MAX_ROOMS } from './rooms.ts'
import type { Player } from './rooms.ts'
import { MAX_CONNECTIONS_PER_ADDRESS, MAX_FAILED_JOINS, MAX_MESSAGES, networkOf, startServer } from './server.ts'
import type { GameServer, ServerOptions } from './server.ts'

const song = { songId: 'abc123', title: 'Metronom', artist: 'Test', durationMs: 1000 }
const live = { combo: 12, multiplier: 2, starPowerActive: false }
const resultOf = (score: number): GameResult =>
  ({ score, stars: 3, hits: 10, misses: 2, maxCombo: 8, accuracy: 10 / 12, fullCombo: false })

const running: GameServer[] = []
afterEach(async () => { await Promise.all(running.splice(0).map((server) => server.close())) })

async function serve(options: ServerOptions = {}): Promise<number> {
  const server = await startServer({ port: 0, startDelayMs: 50, scoreIntervalMs: 20, ...options })
  running.push(server)
  return server.port
}

type Of<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>

/** Echte Verbindung, die jede Nachricht des Servers gegen das Schema prüft. */
async function open(port: number, options?: ClientOptions) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}`, options)
  const inbox: ServerMessage[] = []
  const waiting = new Set<() => void>()
  socket.on('message', (data) => {
    const raw = JSON.parse(data.toString())
    const message = serverMessageSchema.parse(raw)
    expect(message).toEqual(raw) // das Schema kennt jedes Feld
    inbox.push(message)
    for (const check of [...waiting]) check()
  })
  const closed = new Promise<number>((resolve) => socket.on('close', resolve))
  await new Promise((resolve, reject) => socket.on('open', resolve).on('error', reject))

  /** Nächste passende Nachricht, frühere werden verworfen. */
  function next<T extends ServerMessage['type']>(type: T, fits: (message: Of<T>) => boolean = () => true): Promise<Of<T>> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        waiting.delete(check)
        reject(new Error(`Keine passende Nachricht: ${type}`))
      }, 4000)
      function check() {
        const index = inbox.findIndex((message) => message.type === type && fits(message as Of<T>))
        if (index < 0) return
        clearTimeout(timer)
        waiting.delete(check)
        resolve(inbox.splice(0, index + 1).at(-1) as Of<T>)
      }
      waiting.add(check)
      check()
    })
  }
  return {
    socket, inbox, closed, next,
    send: (message: ClientMessage) => socket.send(JSON.stringify(message)),
    room: (fits: (room: RoomState) => boolean) => next('room', fits),
    error: async () => (await next('error')).code,
  }
}

async function join(port: number, name: string, options?: ClientOptions) {
  const client = await open(port, options)
  client.send({ type: 'hello', protocol: PROTOCOL_VERSION, name })
  return { ...client, id: (await client.next('welcome')).playerId }
}
type Client = Awaited<ReturnType<typeof join>>

/** Raum mit so vielen Spielern, der erste ist Host. */
async function lobby(port: number, mode: GameMode, size: number) {
  const host = await join(port, 'Spieler 1')
  host.send({ type: 'createRoom', mode })
  const { code } = await host.next('room')
  const clients = [host]
  for (let number = 2; number <= size; number++) {
    const client = await join(port, `Spieler ${number}`)
    client.send({ type: 'joinRoom', code })
    await client.next('room')
    clients.push(client)
  }
  return { code, clients, host }
}

async function readyUp(clients: Client[]) {
  clients[0]!.send({ type: 'selectSong', ...song })
  for (const client of clients) {
    await client.room((room) => room.song !== null)
    client.send({ type: 'songStatus', has: true })
    client.send({ type: 'setReady', ready: true })
  }
  return clients[0]!.room((room) => room.players.every((player) => player.ready && player.hasSong))
}

/** Von der Lobby bis zum gemeinsamen Startzeitpunkt. */
async function startSong(clients: Client[]) {
  await readyUp(clients)
  clients[0]!.send({ type: 'start' })
  for (const client of clients) {
    await client.next('load')
    client.send({ type: 'loaded' })
  }
  return Promise.all(clients.map(async (client) => (await client.next('startAt')).serverMs))
}

async function finish(clients: Client[], scores: number[]) {
  clients.forEach((client, index) => client.send({ type: 'finished', result: resultOf(scores[index]!) }))
  return clients[0]!.next('results')
}

async function expectError(client: Client, message: ClientMessage, code: ErrorCode) {
  client.send(message)
  expect(await client.error()).toBe(code)
}

test('GET /health antwortet mit 200', async () => {
  const port = await serve()
  expect((await fetch(`http://127.0.0.1:${port}/health`)).status).toBe(200)
  expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(404)
})

test('belegter Port ist ein Fehler, nach dem Beenden ist er wieder frei', async () => {
  const server = await startServer({ port: 0 })
  await expect(startServer({ port: server.port })).rejects.toThrow('EADDRINUSE')
  await server.close()
  await serve({ port: server.port })
})

test('Duell: Lobby, Laden, Start, Punkte und Ergebnis', async () => {
  const port = await serve()
  const { code, clients, host } = await lobby(port, 'duel', 2)
  const guest = clients[1]!
  expect(code).toMatch(new RegExp(`^[${ROOM_CODE_ALPHABET}]{5}$`))

  // Instrument und Schwierigkeit legt der Host für beide fest.
  host.send({ type: 'setRules', instrument: 'drums', difficulty: 'hard' })
  guest.send({ type: 'setLoadout', instrument: 'guitar', difficulty: 'easy', team: 0 })
  const ready = await readyUp(clients)
  expect(ready.hostId).toBe(host.id)
  expect(ready.players).toMatchObject([
    { id: host.id, name: 'Spieler 1', instrument: 'drums', difficulty: 'hard', team: 0 },
    { id: guest.id, name: 'Spieler 2', instrument: 'drums', difficulty: 'hard', team: 1 },
  ])

  host.send({ type: 'start' })
  await host.next('load')
  await guest.next('load')
  guest.send({ type: 'loaded' })
  host.send({ type: 'ping', t: 7 })
  const pong = await host.next('pong')
  expect(pong.t).toBe(7)
  expect(host.inbox.some((message) => message.type === 'startAt')).toBe(false) // Host lädt noch
  host.send({ type: 'loaded' })
  const [hostStart, guestStart] = await Promise.all([host.next('startAt'), guest.next('startAt')])
  expect(guestStart.serverMs).toBe(hostStart.serverMs)
  expect(hostStart.serverMs).toBeGreaterThan(pong.serverMs + 49)

  host.send({ type: 'score', score: 500, ...live })
  guest.send({ type: 'score', score: 700, ...live })
  const scores = await guest.next('scores', ({ players }) => players.every((player) => player.score > 0))
  expect(scores.players).toEqual([{ id: host.id, score: 500, ...live }, { id: guest.id, score: 700, ...live }])

  const results = await finish(clients, [900, 1200])
  expect(results.players).toMatchObject([
    { id: host.id, score: 900, droppedOut: false, result: resultOf(900) },
    { id: guest.id, score: 1200, droppedOut: false, result: resultOf(1200) },
  ])
  expect(results.teams).toEqual([{ team: 0, score: 900 }, { team: 1, score: 1200 }])
  expect(results.winner).toBe(1)

  const after = await host.next('room')
  expect(after.phase).toBe('lobby')
  expect(after.players.map((player) => player.ready)).toEqual([false, false])

  // Zweite Runde im selben Raum, diesmal unentschieden.
  await startSong(clients)
  expect((await finish(clients, [800, 800])).winner).toBe('draw')
})

test('Band: verschiedene Instrumente, freie Schwierigkeit, gemeinsame Punkte', async () => {
  const port = await serve()
  const { clients, host } = await lobby(port, 'band', 3)
  const [, second, third] = clients as [Client, Client, Client]
  const start = await readyUp(clients)
  expect(start.players.map((player) => player.instrument)).toEqual(['guitar', 'rhythm', 'drums'])
  expect(start.players.map((player) => player.team)).toEqual([0, 0, 0])

  // Auch eine volle Band kann tauschen, doppelt starten geht aber nicht.
  second.send({ type: 'setLoadout', instrument: 'drums', difficulty: 'expert', team: 1 })
  await host.room((room) => room.players[1]!.instrument === 'drums')
  await expectError(host, { type: 'start' }, 'INSTRUMENT_TAKEN')
  third.send({ type: 'setLoadout', instrument: 'rhythm', difficulty: 'easy', team: 0 })
  const swapped = await host.room((room) => room.players[2]!.instrument === 'rhythm')
  expect(swapped.players.map((player) => player.difficulty)).toEqual(['medium', 'expert', 'easy'])
  expect(swapped.players[1]!.team).toBe(0)

  await startSong(clients)
  const results = await finish(clients, [100, 200, 300])
  expect(results.teams).toEqual([{ team: 0, score: 600 }])
  expect(results.winner).toBeNull()
})

test('Teams: gleich groß, Schwierigkeit vom Host, Punkte pro Team', async () => {
  const port = await serve()
  const { clients, host } = await lobby(port, 'teams', 6)
  host.send({ type: 'setRules', difficulty: 'expert' })
  const start = await readyUp(clients)
  expect(start.players.map(({ team, instrument }) => `${team} ${instrument}`)).toEqual(
    ['0 guitar', '1 guitar', '0 rhythm', '1 rhythm', '0 drums', '1 drums'])

  const last = clients[5]!
  last.send({ type: 'setLoadout', instrument: 'drums', difficulty: 'easy', team: 0 })
  const moved = await host.room((room) => room.players[5]!.team === 0)
  expect(moved.players.every((player) => player.difficulty === 'expert')).toBe(true)
  await expectError(host, { type: 'start' }, 'TEAMS_UNEVEN')
  last.send({ type: 'setLoadout', instrument: 'guitar', difficulty: 'easy', team: 1 })
  await host.room((room) => room.players[5]!.team === 1)
  await expectError(host, { type: 'start' }, 'INSTRUMENT_TAKEN')
  last.send({ type: 'setLoadout', instrument: 'drums', difficulty: 'easy', team: 1 })
  await host.room((room) => room.players[5]!.instrument === 'drums')

  const starts = await startSong(clients)
  expect(new Set(starts).size).toBe(1)
  const results = await finish(clients, [100, 1, 100, 1, 100, 1])
  expect(results.teams).toEqual([{ team: 0, score: 300 }, { team: 1, score: 3 }])
  expect(results.winner).toBe(0)
})

test('Start nur mit Lied, Gegner und wenn alle bereit sind', async () => {
  const port = await serve()
  const { code, host } = await lobby(port, 'duel', 1)
  await expectError(host, { type: 'start' }, 'NO_SONG')
  await readyUp([host])
  await expectError(host, { type: 'start' }, 'NOT_ENOUGH_PLAYERS')

  const guest = await join(port, 'Gast')
  guest.send({ type: 'joinRoom', code: ` ${code.toLowerCase()} ` })
  expect((await guest.next('room')).song).toEqual(song)
  await expectError(host, { type: 'start' }, 'SONG_MISSING')
  guest.send({ type: 'songStatus', has: true })
  await host.room((room) => room.players[1]!.hasSong)
  await expectError(host, { type: 'start' }, 'NOT_READY')

  // Ein neues Lied verlangt neue Zustimmung.
  host.send({ type: 'selectSong', ...song, songId: 'anderes' })
  const changed = await guest.room((room) => room.song?.songId === 'anderes')
  expect(changed.players.some((player) => player.ready || player.hasSong)).toBe(false)
})

test('voller Raum, falscher Code und Aktionen außer der Reihe', async () => {
  const port = await serve()
  const { code, clients, host } = await lobby(port, 'duel', 2)
  const third = await join(port, 'Dritter')
  await expectError(third, { type: 'joinRoom', code }, 'ROOM_FULL')
  await expectError(third, { type: 'joinRoom', code: '00000' }, 'ROOM_NOT_FOUND')
  await expectError(third, { type: 'setReady', ready: true }, 'NOT_IN_ROOM')
  await expectError(host, { type: 'createRoom', mode: 'band' }, 'ALREADY_IN_ROOM')
  const hostOnly: ClientMessage[] = [
    { type: 'setMode', mode: 'band' }, { type: 'selectSong', ...song }, { type: 'setRules' }, { type: 'start' },
  ]
  for (const message of hostOnly) await expectError(clients[1]!, message, 'NOT_HOST')

  host.send({ type: 'setMode', mode: 'band' })
  await host.room((room) => room.mode === 'band')
  third.send({ type: 'joinRoom', code })
  expect((await third.next('room')).players).toHaveLength(3)
  await expectError(host, { type: 'setMode', mode: 'duel' }, 'TOO_MANY_PLAYERS')

  await startSong(clients.concat(third))
  await expectError(host, { type: 'setMode', mode: 'teams' }, 'ROUND_RUNNING')
  third.send({ type: 'leaveRoom' })
  await host.room((room) => room.players.length === 2)
  await expectError(third, { type: 'joinRoom', code }, 'ROUND_RUNNING')
})

test('Host-Wechsel, leere Räume verschwinden', async () => {
  const port = await serve()
  const { code, clients, host } = await lobby(port, 'band', 3)
  const [, second, third] = clients as [Client, Client, Client]
  host.socket.close()
  expect((await second.room((room) => room.players.length === 2)).hostId).toBe(second.id)
  second.send({ type: 'setMode', mode: 'duel' })
  await third.room((room) => room.mode === 'duel')

  second.send({ type: 'leaveRoom' })
  expect((await third.room((room) => room.players.length === 1)).hostId).toBe(third.id)
  third.send({ type: 'leaveRoom' })
  await expectError(third, { type: 'joinRoom', code }, 'ROOM_NOT_FOUND')
})

test('Abbruch mitten im Lied: Runde läuft weiter, Aussteiger gewinnt nicht', async () => {
  const port = await serve()
  const { clients, host } = await lobby(port, 'duel', 2)
  const guest = clients[1]!
  await startSong(clients)
  host.send({ type: 'score', score: 5000, ...live })
  await guest.next('scores', ({ players }) => players[0]!.score === 5000)
  host.socket.terminate()

  const left = await guest.room((room) => room.players.length === 1)
  expect(left).toMatchObject({ phase: 'playing', hostId: guest.id })
  guest.send({ type: 'finished', result: resultOf(300) })
  const results = await guest.next('results')
  expect(results.players).toMatchObject([
    { id: host.id, name: 'Spieler 1', score: 5000, droppedOut: true, result: null },
    { id: guest.id, score: 300, droppedOut: false },
  ])
  expect(results.winner).toBe(1)
})

test('fertig gespielt und dann gegangen zählt nicht als ausgestiegen', async () => {
  const port = await serve()
  const { clients, host } = await lobby(port, 'duel', 2)
  const guest = clients[1]!
  await startSong(clients)
  host.send({ type: 'finished', result: resultOf(900) })
  host.send({ type: 'leaveRoom' })
  await guest.room((room) => room.players.length === 1)
  guest.send({ type: 'finished', result: resultOf(300) })
  const results = await guest.next('results')
  expect(results.players[0]).toMatchObject({ score: 900, droppedOut: false })
  expect(results.winner).toBe(0)
})

test('wer nicht rechtzeitig lädt, fliegt aus der Runde, aber nicht aus dem Raum', async () => {
  const port = await serve({ loadTimeoutMs: 400 })
  const { clients, host } = await lobby(port, 'duel', 2)
  const guest = clients[1]!
  await readyUp(clients)
  host.send({ type: 'start' })
  await host.next('load')
  host.send({ type: 'loaded' })
  expect(await guest.error()).toBe('TIMED_OUT')
  await host.next('startAt')
  guest.send({ type: 'finished', result: resultOf(9999) }) // zählt nicht mehr
  host.send({ type: 'finished', result: resultOf(100) })
  const results = await guest.next('results')
  expect(results.players[1]).toMatchObject({ droppedOut: true, score: 0 })
  expect(results.winner).toBe(0)
  expect(guest.inbox.some((message) => message.type === 'startAt')).toBe(false)
  expect((await guest.next('room')).players).toHaveLength(2)

  // Lädt niemand, geht es ohne Ergebnis zurück in die Lobby.
  await readyUp(clients)
  host.send({ type: 'start' })
  await host.next('load')
  await host.room((room) => room.phase === 'lobby')
})

test('fehlt nach dem Lied ein Ergebnis, endet die Runde trotzdem', async () => {
  const port = await serve({ finishGraceMs: 100 })
  const { clients, host } = await lobby(port, 'duel', 2)
  await startSong(clients)
  host.send({ type: 'finished', result: resultOf(100) })
  expect(await clients[1]!.error()).toBe('TIMED_OUT')
  expect((await host.next('results')).winner).toBe(0)
})

test('kaputte Nachrichten werden abgelehnt, die Verbindung bleibt', async () => {
  const port = await serve()
  const client = await open(port)
  const broken = ['', 'kein json', 'null', '[]', '{}', '{"type":"gibtsNicht"}', '{"type":"hello","protocol":1}',
    '{"type":"createRoom","mode":"solo"}', '{"type":"ping","t":"1"}',
    JSON.stringify({ type: 'finished', result: { ...resultOf(1), score: -1 } }),
    JSON.stringify({ type: 'selectSong', ...song, durationMs: 1e12 })]
  for (const text of broken) {
    client.socket.send(text)
    expect(await client.error()).toBe('BAD_MESSAGE')
  }
  client.send({ type: 'createRoom', mode: 'duel' })
  expect(await client.error()).toBe('HELLO_REQUIRED')
  client.send({ type: 'hello', protocol: PROTOCOL_VERSION, name: 'Da' })
  await client.next('welcome')
})

test('falsche Version wird gemeldet und getrennt', async () => {
  const client = await open(await serve())
  client.send({ type: 'hello', protocol: PROTOCOL_VERSION + 1, name: 'Neu' })
  expect(await client.error()).toBe('VERSION_MISMATCH')
  expect(await client.closed).toBe(1008)
})

test('zu große Nachricht trennt nur den Absender', async () => {
  const port = await serve()
  const { clients, host } = await lobby(port, 'duel', 2)
  const guest = clients[1]!
  const envelope = JSON.stringify({ type: 'hello', protocol: PROTOCOL_VERSION, name: '' }).length
  guest.send({ type: 'hello', protocol: PROTOCOL_VERSION, name: 'x'.repeat(MAX_MESSAGE_BYTES - envelope) })
  expect(await guest.error()).toBe('BAD_MESSAGE') // genau 4 KB kommen an, nur ein zweites hello ist falsch
  guest.send({ type: 'hello', protocol: PROTOCOL_VERSION, name: 'x'.repeat(MAX_MESSAGE_BYTES - envelope + 1) })
  expect(await guest.closed).toBe(1009)
  await host.room((room) => room.players.length === 1)
})

test('zu viele Nachrichten trennen die Verbindung', async () => {
  const client = await open(await serve())
  for (let t = 0; t <= MAX_MESSAGES; t++) client.send({ type: 'ping', t })
  expect(await client.error()).toBe('TOO_MANY_MESSAGES')
  expect(await client.closed).toBe(1008)
})

test('nach einem Netzaussetzer dürfen gestaute Nachrichten auf einmal ankommen', async () => {
  const client = await open(await serve())
  // Länger als 30 s hält der Server eine stille Verbindung nicht: je Sekunde 5 Punktestände, dazu zwei Runden mit 10 Pings.
  const last = 30 * 5 + 2 * 10
  for (let t = 1; t <= last; t++) client.send({ type: 'ping', t })
  await client.next('pong', ({ t }) => t === last)
  expect(client.socket.readyState).toBe(WebSocket.OPEN)
})

test('Raumcodes lassen sich nicht durchprobieren, auch nicht mit neuer Verbindung', async () => {
  const port = await serve({ trustProxy: true })
  const { code } = await lobby(port, 'duel', 1)
  const from = (address: string) => ({ headers: { 'X-Forwarded-For': address } })
  const attacker = await join(port, 'Rater', from('erfunden, 203.0.113.1'))
  for (let i = 0; i < MAX_FAILED_JOINS; i++) await expectError(attacker, { type: 'joinRoom', code: 'AAAA' }, 'ROOM_NOT_FOUND')
  await expectError(attacker, { type: 'joinRoom', code }, 'TOO_MANY_ATTEMPTS')
  const again = await join(port, 'Rater', from('anders erfunden, 203.0.113.1'))
  await expectError(again, { type: 'joinRoom', code }, 'TOO_MANY_ATTEMPTS')

  const friend = await join(port, 'Freund', from('203.0.113.2'))
  friend.send({ type: 'joinRoom', code })
  expect((await friend.next('room')).players).toHaveLength(2)
})

test('höchstens 50 Verbindungen pro Adresse, geschlossene zählen nicht mehr', async () => {
  const port = await serve({ trustProxy: true })
  const from = (address: string) => ({ headers: { 'X-Forwarded-For': address } })
  const crowd = await Promise.all(Array.from({ length: MAX_CONNECTIONS_PER_ADDRESS }, () => open(port, from('203.0.113.1'))))
  await expect(open(port, from('203.0.113.1'))).rejects.toThrow('429')
  await join(port, 'Freund', from('203.0.113.2'))

  crowd[0]!.socket.close()
  await crowd[0]!.closed
  await expect.poll(() => open(port, from('203.0.113.1')).then(() => true, () => false)).toBe(true)
  await expect(open(port, from('203.0.113.1'))).rejects.toThrow('429')
})

test('IPv6-Adressen zählen pro /64-Netz', () => {
  expect(networkOf('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:1:2')
  expect(networkOf('2001:db8:1:2::7')).toBe('2001:db8:1:2')
  expect(networkOf('2001:db8::7')).toBe('2001:db8:0:0')
  expect(networkOf('1::3:4:5:6:7:8')).toBe('1:0:3:4')
  expect(networkOf('::ffff:203.0.113.1')).toBe('::ffff:203.0.113.1')
  expect(networkOf('203.0.113.1')).toBe('203.0.113.1')
})

test('tote Verbindungen werden geschlossen, lebende nicht', async () => {
  const port = await serve({ pingIntervalMs: 100 })
  const { code, host } = await lobby(port, 'duel', 1)
  const dead = await join(port, 'Weg', { autoPong: false })
  dead.send({ type: 'joinRoom', code })
  await host.room((room) => room.players.length === 2)
  await dead.closed
  expect((await host.room((room) => room.players.length === 1)).hostId).toBe(host.id)
})

test('Namen werden gekürzt und von Steuerzeichen befreit', async () => {
  expect(cleanText('\u0000A\nl\u202Ee\u200Bx\u001b ', 20)).toBe('Alex')
  expect(cleanText('🎸'.repeat(30), 20)).toBe('🎸'.repeat(20))

  const client = await join(await serve(), '\u0007\u200B')
  client.send({ type: 'createRoom', mode: 'band' })
  expect((await client.next('room')).players[0]!.name).toBe('Spieler')
})

test('höchstens 1000 Räume', () => {
  const rooms = createRooms({ loadTimeoutMs: 1, startDelayMs: 1, scoreIntervalMs: 1, finishGraceMs: 1 })
  const player = (id: number): Player => ({
    state: {
      id: `${id}`, name: '', instrument: 'guitar', difficulty: 'easy',
      team: 0, ready: false, hasSong: false,
    },
    room: null,
    send: () => {},
  })
  const players = Array.from({ length: MAX_ROOMS }, (_, id) => player(id))
  for (const one of players) expect(rooms.handle(one, { type: 'createRoom', mode: 'band' })).toBeUndefined()
  const late = player(MAX_ROOMS)
  expect(rooms.handle(late, { type: 'createRoom', mode: 'band' })).toBe('SERVER_FULL')
  rooms.leave(players[0]!)
  expect(rooms.handle(late, { type: 'createRoom', mode: 'band' })).toBeUndefined()
})
