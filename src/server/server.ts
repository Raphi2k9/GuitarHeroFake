// HTTP- und WebSocket-Server: Verbindungen, Grenzen und das Prüfen jeder Nachricht.
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import type { IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { WebSocketServer } from 'ws'
import type { WebSocket } from 'ws'
import { clientMessageSchema, MAX_MESSAGE_BYTES, MAX_NAME_LENGTH, PROTOCOL_VERSION } from '../shared/protocol.ts'
import type { ClientMessage, ServerMessage } from '../shared/protocol.ts'
import { DEFAULT_SETTINGS } from '../shared/types.ts'
import { cleanText, createRooms, serverNow } from './rooms.ts'
import type { Player, Timing } from './rooms.ts'

export const MAX_MESSAGES = 300 // pro Verbindung und Zeitfenster
const MESSAGE_WINDOW_MS = 10_000 // so lang, dass nach einem Netzaussetzer alles Gestaute auf einmal ankommen darf
export const MAX_FAILED_JOINS = 10 // pro Adresse und Zeitfenster
export const MAX_CONNECTIONS_PER_ADDRESS = 50 // sonst könnte einer alle Räume belegen
const TOO_MANY_REQUESTS = 429      // HTTP-Status, die Verbindung kommt dann gar nicht erst zustande
const MAX_BUFFERED_BYTES = 256 * 1024
const POLICY_VIOLATION = 1008      // WebSocket-Schließcode

const DEFAULTS = {
  port: 8080,              // 0 = irgendein freier Port
  trustProxy: false,       // Adresse aus X-Forwarded-For nehmen, nur hinter einem eigenen Proxy einschalten
  loadTimeoutMs: 30_000,
  startDelayMs: 4_000,
  scoreIntervalMs: 200,
  finishGraceMs: 30_000,
  pingIntervalMs: 15_000,  // ohne Antwort bis zum nächsten Ping gilt eine Verbindung als tot
  joinWindowMs: 60_000,
}
export type ServerOptions = Partial<typeof DEFAULTS & Timing>
export interface GameServer { port: number; close(): Promise<void> }

/** Ein Anschluss bekommt meist ein ganzes /64-Netz, deshalb zählen bei IPv6 nur die ersten vier Blöcke. */
export function networkOf(address: string): string {
  if (!address.includes(':') || address.includes('.')) return address // IPv4, auch als ::ffff:1.2.3.4
  const [head = [], tail = []] = address.split('::').map((part) => part.split(':').filter(Boolean))
  const zeros = Array<string>(Math.max(0, 8 - head.length - tail.length)).fill('0')
  return [...head, ...zeros, ...tail].slice(0, 4).join(':')
}

function parseMessage(data: string): ClientMessage | undefined {
  try {
    return clientMessageSchema.parse(JSON.parse(data))
  } catch {
    return undefined
  }
}

export async function startServer(options: ServerOptions = {}): Promise<GameServer> {
  const config = { ...DEFAULTS, ...options }
  const http = createServer((request, response) => {
    const healthy = request.url === '/health'
    response.writeHead(healthy ? 200 : 404, { 'Content-Type': 'text/plain' }).end(healthy ? 'ok' : 'not found')
  })
  http.listen(config.port)
  await once(http, 'listening') // wirft, wenn der Port belegt ist

  const connections = new Map<string, number>()
  const sockets = new WebSocketServer({
    server: http,
    maxPayload: MAX_MESSAGE_BYTES,
    verifyClient: ({ req }, done) =>
      done((connections.get(addressOf(req)) ?? 0) < MAX_CONNECTIONS_PER_ADDRESS, TOO_MANY_REQUESTS),
  })
  const rooms = createRooms(config)
  const alive = new WeakSet<WebSocket>()

  const heartbeat = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!alive.delete(socket)) socket.terminate()
      else socket.ping()
    }
  }, config.pingIntervalMs)

  const failedJoins = new Map<string, number>()
  const joinWindow = setInterval(() => failedJoins.clear(), config.joinWindowMs)

  function addressOf(request: IncomingMessage): string {
    // Der letzte Eintrag stammt vom eigenen Proxy, alles davor kann der Client erfinden.
    const forwarded = config.trustProxy ? request.headers['x-forwarded-for']?.toString().split(',').at(-1)?.trim() : ''
    return networkOf(forwarded || request.socket.remoteAddress || '')
  }

  sockets.on('connection', (socket, request) => {
    const address = addressOf(request)
    connections.set(address, (connections.get(address) ?? 0) + 1)
    let player: Player | null = null
    let messages = 0
    let windowStart = 0

    function send(message: ServerMessage): void {
      // Wer nichts mehr abholt, würde sonst den Speicher füllen.
      if (socket.bufferedAmount > MAX_BUFFERED_BYTES) return socket.terminate()
      socket.send(JSON.stringify(message))
    }

    function receive(message: ClientMessage | undefined): void {
      if (!message) return send({ type: 'error', code: 'BAD_MESSAGE' })
      if (message.type === 'ping') return send({ type: 'pong', t: message.t, serverMs: serverNow() })
      if (message.type === 'hello') {
        if (player) return send({ type: 'error', code: 'BAD_MESSAGE' })
        if (message.protocol !== PROTOCOL_VERSION) {
          send({ type: 'error', code: 'VERSION_MISMATCH' })
          return socket.close(POLICY_VIOLATION)
        }
        const id = randomUUID()
        const name = cleanText(message.name, MAX_NAME_LENGTH) || DEFAULT_SETTINGS.playerName
        player = {
          state: { id, name, instrument: 'guitar', difficulty: 'medium', team: 0, ready: false, hasSong: false },
          room: null,
          send,
        }
        return send({ type: 'welcome', playerId: id, protocol: PROTOCOL_VERSION })
      }
      if (!player) return send({ type: 'error', code: 'HELLO_REQUIRED' })

      const failed = failedJoins.get(address) ?? 0
      if (message.type === 'joinRoom' && failed >= MAX_FAILED_JOINS) return send({ type: 'error', code: 'TOO_MANY_ATTEMPTS' })
      const error = rooms.handle(player, message)
      if (error === 'ROOM_NOT_FOUND') failedJoins.set(address, failed + 1)
      if (error) send({ type: 'error', code: error })
    }

    alive.add(socket)
    socket.on('pong', () => alive.add(socket))
    socket.on('error', () => {}) // zu große oder kaputte Pakete: ws schließt die Verbindung selbst
    socket.on('close', () => {
      const left = connections.get(address)! - 1
      if (left > 0) connections.set(address, left)
      else connections.delete(address)
      if (player) rooms.leave(player)
    })
    socket.on('message', (data) => {
      if (socket.readyState !== socket.OPEN) return
      const now = performance.now()
      if (now - windowStart >= MESSAGE_WINDOW_MS) {
        windowStart = now
        messages = 0
      }
      if (++messages > MAX_MESSAGES) {
        send({ type: 'error', code: 'TOO_MANY_MESSAGES' })
        return socket.close(POLICY_VIOLATION)
      }
      receive(parseMessage(data.toString()))
    })
  })

  return {
    port: (http.address() as AddressInfo).port,
    async close() {
      clearInterval(heartbeat)
      clearInterval(joinWindow)
      for (const socket of sockets.clients) socket.terminate()
      http.close()
      http.closeAllConnections()
      await once(http, 'close')
    },
  }
}
