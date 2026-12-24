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

export const MAX_MESSAGES_PER_SECOND = 30
export const MAX_FAILED_JOINS = 10 // pro Adresse und Zeitfenster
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

  const sockets = new WebSocketServer({ server: http, maxPayload: MAX_MESSAGE_BYTES })
  const rooms = createRooms(config)
  const alive = new WeakSet<WebSocket>()

  const heartbeat = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!alive.delete(socket)) socket.terminate()
      else socket.ping()
    }
  }, config.pingIntervalMs)

  // shortcut: zählt pro Adresse, wer viele IPv6-Adressen hat, umgeht das. Bei Missbrauch pro /64-Netz zählen.
  const failedJoins = new Map<string, number>()
  const joinWindow = setInterval(() => failedJoins.clear(), config.joinWindowMs)

  function addressOf(request: IncomingMessage): string {
    // Der letzte Eintrag stammt vom eigenen Proxy, alles davor kann der Client erfinden.
    const forwarded = config.trustProxy ? request.headers['x-forwarded-for']?.toString().split(',').at(-1)?.trim() : ''
    return forwarded || request.socket.remoteAddress || ''
  }

  sockets.on('connection', (socket, request) => {
    const address = addressOf(request)
    let player: Player | null = null
    let messages = 0
    let windowStart = 0

    const send = (message: ServerMessage) => socket.send(JSON.stringify(message))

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
    socket.on('close', () => { if (player) rooms.leave(player) })
    socket.on('message', (data) => {
      if (socket.readyState !== socket.OPEN) return
      const now = performance.now()
      if (now - windowStart >= 1000) {
        windowStart = now
        messages = 0
      }
      if (++messages > MAX_MESSAGES_PER_SECOND) {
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
