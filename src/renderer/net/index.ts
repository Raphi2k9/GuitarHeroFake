// Verbindung zum Multiplayer-Server.
import { PROTOCOL_VERSION, serverMessageSchema } from '../../shared/protocol'
import type { ClientMessage, ErrorCode, RoomState, ServerMessage } from '../../shared/protocol'
import { t } from '../i18n'
import { createServerClock, PINGS_PER_SYNC } from './clock'

export type NetStatus = 'connecting' | 'connected' | 'disconnected'
export type NetProblem = ErrorCode | 'BAD_ADDRESS' | 'UNREACHABLE' | 'CONNECTION_LOST'
export const problemText = (problem: NetProblem): string => t(`net.${problem}`)

export class NetError extends Error {
  readonly problem: NetProblem
  constructor(problem: NetProblem) {
    super(problem)
    this.problem = problem
  }
}

type MessageOf<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>
type ScoreMessage = Extract<ClientMessage, { type: 'score' }>

export interface NetClient {
  readonly status: NetStatus
  /** Eigene Id im Raum, leer vor der ersten Verbindung. */
  readonly playerId: string
  /** Letzter Stand des Raums, in dem man gerade ist. */
  readonly room: RoomState | null
  /** Fertig, sobald der Server uns kennt. Scheitert mit NetError. Eine bestehende Verbindung wird ersetzt. */
  connect(url: string, name: string): Promise<void>
  /** `score` darf in jedem Bild kommen, gesendet wird höchstens 5× pro Sekunde. Ohne Verbindung passiert nichts. */
  send(message: ClientMessage): void
  on<T extends ServerMessage['type']>(type: T, cb: (message: MessageOf<T>) => void): () => void
  /** `problem` steht nur bei 'disconnected', und nur, wenn die Trennung nicht von close() kommt. */
  onStatus(cb: (status: NetStatus, problem: NetProblem | null) => void): () => void
  /** Zeitpunkt der Server-Uhr als eigene performance.now()-Zeit. */
  serverToPerf(serverMs: number): number
  close(): void
}

const DEFAULTS = { timeoutMs: 5000, syncIntervalMs: 30_000 }
const PING_SPACING_MS = 100
const SCORE_INTERVAL_MS = 200

/** null bei ungültiger Adresse. Der Browser nähme sonst auch http:// und relative Adressen an. */
function openSocket(url: string): WebSocket | null {
  try {
    return ['ws:', 'wss:'].includes(new URL(url).protocol) ? new WebSocket(url) : null
  } catch {
    return null
  }
}

function parseMessage(data: unknown): ServerMessage | undefined {
  try {
    return serverMessageSchema.parse(JSON.parse(String(data)))
  } catch {
    return undefined
  }
}

export function createNetClient(options: Partial<typeof DEFAULTS> = {}): NetClient {
  const { timeoutMs, syncIntervalMs } = { ...DEFAULTS, ...options }
  const listeners = new Map<string, Set<(message: never) => void>>()
  const statusListeners = new Set<(status: NetStatus, problem: NetProblem | null) => void>()
  let status: NetStatus = 'disconnected'
  let playerId = ''
  let room: RoomState | null = null
  let clock = createServerClock()
  let disconnect: (problem: NetProblem | null) => void = () => {}
  let transmit: (message: ClientMessage) => void = () => {}

  let waitingScore: ScoreMessage | null = null
  let scoreTimer: ReturnType<typeof setTimeout> | undefined
  let lastScoreMs = -Infinity

  function setStatus(next: NetStatus, problem: NetProblem | null = null): void {
    status = next
    for (const listener of [...statusListeners]) listener(next, problem)
  }

  function flushScore(): void {
    clearTimeout(scoreTimer)
    scoreTimer = undefined
    if (!waitingScore) return
    lastScoreMs = performance.now()
    transmit(waitingScore)
    waitingScore = null
  }

  function connect(url: string, name: string): Promise<void> {
    disconnect(null)
    return new Promise((resolve, reject) => {
      setStatus('connecting')
      const opened = openSocket(url.trim())
      if (!opened) {
        setStatus('disconnected', 'BAD_ADDRESS')
        return reject(new NetError('BAD_ADDRESS'))
      }
      const socket = opened
      const timers = new Set<ReturnType<typeof setTimeout>>()
      const later = (ms: number, run: () => void) => {
        const timer = setTimeout(() => { timers.delete(timer); run() }, ms)
        timers.add(timer)
        return timer
      }
      let closingProblem: NetProblem | null = null // Grund, den der Server vor dem Trennen nennt
      let answered = true
      let done = false
      clock = createServerClock()

      function end(problem: NetProblem | null): void {
        if (done) return
        done = true
        timers.forEach(clearTimeout)
        clearTimeout(scoreTimer)
        scoreTimer = undefined
        waitingScore = null
        room = null
        transmit = () => {}
        socket.close() // wartet nicht: Bei einer toten Leitung käme `close` erst viel später
        setStatus('disconnected', problem)
        reject(new NetError(problem ?? 'CONNECTION_LOST')) // ohne Wirkung, wenn die Verbindung schon stand
      }
      disconnect = end

      function sync(): void {
        // Seit der letzten Runde kam gar nichts an: Leitung ist tot, auch wenn der Socket das noch nicht weiß.
        if (!answered) return end('CONNECTION_LOST')
        answered = false
        clock.startRound()
        ping(PINGS_PER_SYNC)
        later(syncIntervalMs, sync)
      }

      function ping(count: number): void {
        transmit({ type: 'ping', t: performance.now() })
        if (count > 1) later(PING_SPACING_MS, () => ping(count - 1))
      }

      const connectTimer = later(timeoutMs, () => end('UNREACHABLE'))
      socket.onopen = () => {
        if (done) return
        transmit = (message) => socket.send(JSON.stringify(message))
        sync() // vor `hello`: So ist die erste Antwort vor `welcome` da und serverToPerf() geht sofort
        transmit({ type: 'hello', protocol: PROTOCOL_VERSION, name })
      }
      // Beides, weil Node (Tests) bei einer abgelehnten Verbindung nur `error` meldet.
      socket.onerror = socket.onclose = () =>
        end(closingProblem ?? (status === 'connected' ? 'CONNECTION_LOST' : 'UNREACHABLE'))
      socket.onmessage = ({ data }) => {
        const now = performance.now()
        const message = done ? undefined : parseMessage(data)
        if (!message) return
        answered = true
        if (message.type === 'pong') clock.pong(message.t, message.serverMs, now)
        if (message.type === 'error' && (message.code === 'VERSION_MISMATCH' || message.code === 'TOO_MANY_MESSAGES')) {
          closingProblem = message.code
        }
        if (message.type === 'room') room = message
        if (message.type === 'welcome') {
          clearTimeout(connectTimer)
          playerId = message.playerId
          setStatus('connected')
          resolve()
        }
        for (const listener of [...listeners.get(message.type) ?? []]) listener(message as never)
      }
    })
  }

  return {
    get status() { return status },
    get playerId() { return playerId },
    get room() { return room },
    connect,
    send(message) {
      if (status !== 'connected') return
      if (message.type !== 'score') {
        if (message.type === 'leaveRoom') room = null // darauf antwortet der Server nicht
        flushScore() // sonst käme der letzte Punktestand erst nach `finished` oder `leaveRoom` an
        return transmit(message)
      }
      waitingScore = message
      const waitMs = lastScoreMs + SCORE_INTERVAL_MS - performance.now()
      if (waitMs <= 0) flushScore()
      else scoreTimer ??= setTimeout(flushScore, waitMs)
    },
    on(type, cb) {
      const group = listeners.get(type) ?? new Set()
      listeners.set(type, group)
      group.add(cb)
      return () => { group.delete(cb) }
    },
    onStatus(cb) {
      statusListeners.add(cb)
      return () => { statusListeners.delete(cb) }
    },
    serverToPerf(serverMs) {
      const perfMs = clock.toPerf(serverMs)
      if (perfMs === null) throw new Error('serverToPerf: noch nicht verbunden')
      return perfMs
    },
    close() { disconnect(null) },
  }
}

/** Die eine Verbindung des Spiels. Sie überlebt den Wechsel zwischen Lobby, Spiel und Ergebnis. */
export const net = createNetClient()
