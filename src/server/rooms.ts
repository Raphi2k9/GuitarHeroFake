// Räume und Runden. Weiß nichts von WebSockets: Spieler bekommen Nachrichten über `send`.
import { randomInt } from 'node:crypto'
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, ROOM_SIZE } from '../shared/protocol.ts'
import type {
  ClientMessage, ErrorCode, PlayerResult, PlayerScore, PlayerState, RoomState, ServerMessage,
} from '../shared/protocol.ts'
import { INSTRUMENTS } from '../shared/types.ts'
import type { GameResult } from '../shared/types.ts'

export const MAX_ROOMS = 1000
const MAX_TITLE_LENGTH = 200

/** Uhr des Servers in Millisekunden. Springt nicht, wenn die Systemzeit gestellt wird. */
export const serverNow = () => performance.timeOrigin + performance.now()

/** Entfernt Steuer- und unsichtbare Zeichen und kürzt, ohne Emojis zu zerschneiden. */
export function cleanText(text: string, maxLength: number): string {
  return [...text.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '')].slice(0, maxLength).join('').trim()
}

export interface Timing {
  loadTimeoutMs: number   // so lange darf das Laden dauern
  startDelayMs: number    // Vorlauf von `startAt`
  scoreIntervalMs: number // Abstand der `scores`
  finishGraceMs: number   // so lange nach Liedende wird auf `finished` gewartet
}
export interface Player {
  state: PlayerState
  room: Room | null
  send(message: ServerMessage): void
}
interface RoundEntry {
  player: Pick<PlayerState, 'id' | 'name' | 'instrument' | 'difficulty' | 'team'>
  loaded: boolean
  droppedOut: boolean
  live: PlayerScore
  result: GameResult | null
}
interface Room extends Omit<RoomState, 'hostId' | 'players'> {
  players: Player[] // in der Reihenfolge des Beitritts, der erste ist Host
  round: Map<string, RoundEntry>
  deadline?: NodeJS.Timeout
  scoreTimer?: NodeJS.Timeout
}
type RoomMessage = Exclude<ClientMessage, { type: 'hello' | 'ping' }>

export function createRooms(timing: Timing) {
  const rooms = new Map<string, Room>()

  function broadcast(room: Room, message: ServerMessage): void {
    for (const player of room.players) player.send(message)
  }

  function broadcastRoom(room: Room): void {
    const { code, mode, phase, song, rules, players } = room
    broadcast(room, {
      type: 'room', code, mode, phase, song, rules,
      hostId: players[0]!.state.id,
      players: players.map((player) => player.state),
    })
  }

  function newCode(): string {
    let code: string
    do {
      code = Array.from({ length: ROOM_CODE_LENGTH }, () => ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)]).join('')
    } while (rooms.has(code))
    return code
  }

  /** Was der Host je nach Modus für alle festlegt. */
  function applyRules({ mode, rules }: Room, { state }: Player): void {
    if (mode === 'duel') state.instrument = rules.instrument
    if (mode !== 'band') state.difficulty = rules.difficulty
  }

  /** Setzt einen Spieler in das kleinere Team und auf ein dort freies Instrument. */
  function seat(room: Room, player: Player): void {
    const { state } = player
    const inTeam = (team: number) => room.players.filter((other) => other.state.team === team)
    state.team = room.mode !== 'band' && inTeam(1).length < inTeam(0).length ? 1 : 0
    const taken = inTeam(state.team).map((other) => other.state.instrument)
    state.instrument = [state.instrument, ...INSTRUMENTS].find((name) => !taken.includes(name)) ?? state.instrument
    state.ready = false
    applyRules(room, player)
    room.players.push(player)
    player.room = room
  }

  function startProblem({ mode, song, players }: Room): ErrorCode | undefined {
    const states = players.map((player) => player.state)
    const inTeam = (team: number) => states.filter((state) => state.team === team).length
    if (!song) return 'NO_SONG'
    if (mode !== 'band' && inTeam(0) !== inTeam(1)) return mode === 'duel' ? 'NOT_ENOUGH_PLAYERS' : 'TEAMS_UNEVEN'
    if (new Set(states.map((state) => `${state.team} ${state.instrument}`)).size < states.length) return 'INSTRUMENT_TAKEN'
    if (!states.every((state) => state.hasSong)) return 'SONG_MISSING'
    if (!states.every((state) => state.ready)) return 'NOT_READY'
  }

  function startLoading(room: Room): void {
    room.phase = 'loading'
    room.round = new Map(room.players.map(({ state: { id, name, instrument, difficulty, team } }) => [id, {
      player: { id, name, instrument, difficulty, team },
      loaded: false,
      droppedOut: false,
      live: { id, score: 0, combo: 0, multiplier: 1, starPowerActive: false },
      result: null,
    }]))
    room.deadline = setTimeout(dropMissing, timing.loadTimeoutMs, room)
    broadcastRoom(room)
    broadcast(room, { type: 'load' })
  }

  function startPlaying(room: Room): void {
    clearTimeout(room.deadline)
    room.phase = 'playing'
    room.deadline = setTimeout(dropMissing, timing.startDelayMs + room.song!.durationMs + timing.finishGraceMs, room)
    room.scoreTimer = setInterval(() => {
      broadcast(room, { type: 'scores', players: [...room.round.values()].map((entry) => entry.live) })
    }, timing.scoreIntervalMs)
    broadcastRoom(room)
    const serverMs = serverNow() + timing.startDelayMs
    for (const player of room.players) {
      if (!room.round.get(player.state.id)!.droppedOut) player.send({ type: 'startAt', serverMs })
    }
  }

  function sendResults(room: Room): void {
    const players = [...room.round.values()].map(({ player, live, droppedOut, result }): PlayerResult =>
      ({ ...player, score: result?.score ?? live.score, droppedOut, result }))
    const teams = ([0, 1] as const)
      .map((team) => ({ team, members: players.filter((player) => player.team === team) }))
      .filter(({ members }) => members.length > 0)
      .map(({ team, members }) => ({
        team,
        score: members.reduce((sum, player) => sum + player.score, 0),
        stayed: members.some((player) => !player.droppedOut),
      }))
    // Ein komplett ausgestiegenes Team kann nicht gewinnen.
    const contenders = teams.filter((team) => team.stayed)
    const best = contenders.filter((team) => team.score === Math.max(...contenders.map(({ score }) => score)))
    broadcast(room, {
      type: 'results',
      players,
      teams: teams.map(({ team, score }) => ({ team, score })),
      winner: room.mode === 'band' ? null : best.length === 1 ? best[0]!.team : 'draw',
    })
  }

  function stopTimers(room: Room): void {
    clearTimeout(room.deadline)
    clearInterval(room.scoreTimer)
  }

  /** Geht weiter, sobald auf niemanden mehr gewartet wird: vom Laden zum Lied, vom Lied zum Ergebnis. */
  function advance(room: Room): void {
    const active = [...room.round.values()].filter((entry) => !entry.droppedOut)
    if (room.phase === 'loading' && active.length > 0) {
      if (active.every((entry) => entry.loaded)) startPlaying(room)
      return
    }
    if (room.phase === 'playing') {
      if (!active.every((entry) => entry.result)) return
      sendResults(room)
    }
    stopTimers(room)
    room.phase = 'lobby'
    room.round.clear()
    for (const { state } of room.players) state.ready = false
    broadcastRoom(room)
  }

  /** Zeit abgelaufen: Wer noch nicht geladen oder kein Ergebnis geschickt hat, fliegt aus der Runde. */
  function dropMissing(room: Room): void {
    for (const player of room.players) {
      const entry = room.round.get(player.state.id)!
      if (entry.droppedOut || (room.phase === 'loading' ? entry.loaded : entry.result)) continue
      entry.droppedOut = true
      player.send({ type: 'error', code: 'TIMED_OUT' })
    }
    advance(room)
  }

  function leave(player: Player): void {
    const { room } = player
    if (!room) return
    player.room = null
    room.players = room.players.filter((other) => other !== player)
    if (room.players.length === 0) {
      stopTimers(room)
      rooms.delete(room.code)
      return
    }
    broadcastRoom(room)
    const entry = room.round.get(player.state.id)
    if (entry && !entry.result) {
      entry.droppedOut = true
      advance(room)
    }
  }

  /** Betritt einen Raum. Neue Spieler müssen erst melden, ob sie das Lied haben. */
  function enter(room: Room, player: Player): void {
    player.state.hasSong = false
    seat(room, player)
    broadcastRoom(room)
  }

  function handleOutside(player: Player, message: RoomMessage): ErrorCode | undefined {
    if (message.type === 'createRoom') {
      if (rooms.size >= MAX_ROOMS) return 'SERVER_FULL'
      const room: Room = {
        code: newCode(), mode: message.mode, phase: 'lobby', song: null,
        rules: { instrument: 'guitar', difficulty: 'medium' }, players: [], round: new Map(),
      }
      rooms.set(room.code, room)
      enter(room, player)
    } else if (message.type === 'joinRoom') {
      const room = rooms.get(message.code.trim().toUpperCase())
      if (!room) return 'ROOM_NOT_FOUND'
      if (room.players.length >= ROOM_SIZE[room.mode]) return 'ROOM_FULL'
      if (room.phase !== 'lobby') return 'ROUND_RUNNING'
      enter(room, player)
    } else return 'NOT_IN_ROOM'
  }

  function handleRound(room: Room, player: Player, message: RoomMessage): void {
    const entry = room.round.get(player.state.id)
    if (!entry || entry.droppedOut || entry.result) return // verspätet, kein Fehler
    if (message.type === 'loaded' && room.phase === 'loading') {
      entry.loaded = true
      advance(room)
    }
    // shortcut: Punkte werden dem Client geglaubt, gut genug für Freunde, vor einer Rangliste hier nachrechnen.
    if (message.type === 'score' && room.phase === 'playing') {
      const { score, combo, multiplier, starPowerActive } = message
      entry.live = { id: player.state.id, score, combo, multiplier, starPowerActive }
    }
    if (message.type === 'finished' && room.phase === 'playing') {
      entry.result = message.result
      entry.live = { ...entry.live, score: message.result.score }
      advance(room)
    }
  }

  function handleLobby(room: Room, player: Player, message: RoomMessage): ErrorCode | undefined {
    const { state } = player
    const hostOnly = ['setMode', 'selectSong', 'setRules', 'start'].includes(message.type)
    if (hostOnly && player !== room.players[0]) return 'NOT_HOST'
    if (room.phase !== 'lobby') return 'ROUND_RUNNING'
    switch (message.type) {
      case 'setMode': {
        const { players } = room
        if (players.length > ROOM_SIZE[message.mode]) return 'TOO_MANY_PLAYERS'
        room.mode = message.mode
        room.players = []
        for (const other of players) seat(room, other)
        break
      }
      case 'selectSong':
        room.song = {
          songId: message.songId,
          title: cleanText(message.title, MAX_TITLE_LENGTH),
          artist: cleanText(message.artist, MAX_TITLE_LENGTH),
          durationMs: message.durationMs,
        }
        for (const other of room.players) Object.assign(other.state, { hasSong: false, ready: false })
        break
      case 'setRules':
        room.rules = {
          instrument: message.instrument ?? room.rules.instrument,
          difficulty: message.difficulty ?? room.rules.difficulty,
        }
        for (const other of room.players) {
          applyRules(room, other)
          other.state.ready = false
        }
        break
      case 'setLoadout':
        // Doppelte Instrumente verhindert erst `start`, sonst könnte eine volle Band nicht tauschen.
        state.instrument = message.instrument
        state.difficulty = message.difficulty
        if (room.mode === 'teams') state.team = message.team
        applyRules(room, player)
        break
      case 'setReady':
        state.ready = message.ready
        break
      case 'start': {
        const problem = startProblem(room)
        if (!problem) startLoading(room)
        return problem
      }
    }
    broadcastRoom(room)
  }

  /** Verarbeitet eine Nachricht und gibt den Fehler für den Absender zurück. */
  function handle(player: Player, message: RoomMessage): ErrorCode | undefined {
    const { room } = player
    if (!room) return handleOutside(player, message)
    switch (message.type) {
      case 'createRoom':
      case 'joinRoom':
        return 'ALREADY_IN_ROOM'
      case 'leaveRoom':
        leave(player)
        break
      case 'songStatus':
        player.state.hasSong = message.has
        broadcastRoom(room)
        break
      case 'loaded':
      case 'score':
      case 'finished':
        handleRound(room, player, message)
        break
      default:
        return handleLobby(room, player, message)
    }
  }

  return { handle, leave }
}
