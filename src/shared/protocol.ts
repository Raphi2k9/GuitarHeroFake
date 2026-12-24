// Nachrichten zwischen Spiel und Multiplayer-Server, als JSON mit dem Feld `type`.
import { z } from 'zod'
import { DIFFICULTIES, INSTRUMENTS } from './types.ts'
import type { GameResult } from './types.ts'

/** Erhöhen, sobald ein älteres Spiel mit dem Server nicht mehr zurechtkommt. */
export const PROTOCOL_VERSION = 1
export const MAX_MESSAGE_BYTES = 4096
export const MAX_NAME_LENGTH = 20
export const ROOM_CODE_LENGTH = 5
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // ohne 0 O 1 I L

export const GAME_MODES = ['duel', 'band', 'teams'] as const
export type GameMode = (typeof GAME_MODES)[number]
export const ROOM_SIZE: Record<GameMode, number> = { duel: 2, band: 3, teams: 6 }

export const ERROR_CODES = [
  'VERSION_MISMATCH',   // Verbindung wird danach geschlossen
  'TOO_MANY_MESSAGES',  // Verbindung wird danach geschlossen
  'BAD_MESSAGE',        // kein JSON oder passt zu keinem Schema
  'HELLO_REQUIRED',     // erste Nachricht muss `hello` sein
  'ROOM_NOT_FOUND',
  'ROOM_FULL',
  'TOO_MANY_ATTEMPTS',  // zu viele falsche Raumcodes, eine Minute warten
  'SERVER_FULL',        // keine weiteren Räume möglich
  'ALREADY_IN_ROOM',
  'NOT_IN_ROOM',
  'NOT_HOST',
  'ROUND_RUNNING',      // geht nur in der Lobby
  'TOO_MANY_PLAYERS',   // der neue Modus hat zu wenige Plätze
  // Gründe, warum `start` nicht geht
  'NO_SONG', 'SONG_MISSING', 'NOT_READY', 'NOT_ENOUGH_PLAYERS', 'TEAMS_UNEVEN', 'INSTRUMENT_TAKEN',
  'TIMED_OUT',          // zu lange nicht geladen oder kein Ergebnis geschickt: raus aus der Runde, nicht aus dem Raum
] as const
export type ErrorCode = (typeof ERROR_CODES)[number]

const instrument = z.enum(INSTRUMENTS)
const difficulty = z.enum(DIFFICULTIES)
const mode = z.enum(GAME_MODES)
const team = z.literal([0, 1])
const count = z.int().nonnegative()

export const songSchema = z.object({
  songId: z.string().min(1).max(128),
  title: z.string(),
  artist: z.string(),
  durationMs: z.number().nonnegative().max(24 * 60 * 60 * 1000), // längere Zeiten sprengen setTimeout
})
export type OnlineSong = z.infer<typeof songSchema>

export const gameResultSchema = z.object({
  score: count,
  stars: count.max(5),
  hits: count,
  misses: count,
  maxCombo: count,
  accuracy: z.number().min(0).max(1),
  fullCombo: z.boolean(),
}) satisfies z.ZodType<GameResult>

const liveScore = { score: count, combo: count, multiplier: count, starPowerActive: z.boolean() }

export const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('hello'), protocol: z.int(), name: z.string() }),
  z.object({ type: z.literal('createRoom'), mode }),
  z.object({ type: z.literal('joinRoom'), code: z.string() }), // Groß-/Kleinschreibung egal
  z.object({ type: z.literal('leaveRoom') }),
  z.object({ type: z.literal('setMode'), mode }),
  z.object({ type: z.literal('selectSong'), ...songSchema.shape }),
  z.object({ type: z.literal('setRules'), instrument: instrument.optional(), difficulty: difficulty.optional() }),
  z.object({ type: z.literal('songStatus'), has: z.boolean() }),
  z.object({ type: z.literal('setLoadout'), instrument, difficulty, team }),
  z.object({ type: z.literal('setReady'), ready: z.boolean() }),
  z.object({ type: z.literal('start') }),
  z.object({ type: z.literal('loaded') }),
  z.object({ type: z.literal('score'), ...liveScore }),
  z.object({ type: z.literal('finished'), result: gameResultSchema }),
  z.object({ type: z.literal('ping'), t: z.number() }),
])
export type ClientMessage = z.infer<typeof clientMessageSchema>

/** Wer spielt was. Im Duell ist jeder sein eigenes Team, in der Band sind alle Team 0. */
const lineup = { id: z.string(), name: z.string(), instrument, difficulty, team }

export const playerStateSchema = z.object({ ...lineup, ready: z.boolean(), hasSong: z.boolean() })
export type PlayerState = z.infer<typeof playerStateSchema>

export const roomStateSchema = z.object({
  code: z.string(),
  mode,
  phase: z.enum(['lobby', 'loading', 'playing']),
  hostId: z.string(),
  song: songSchema.nullable(),
  rules: z.object({ instrument, difficulty }), // Duell: beides gilt, Teams: nur difficulty, Band: nichts
  players: z.array(playerStateSchema),
})
export type RoomState = z.infer<typeof roomStateSchema>

export const playerScoreSchema = z.object({ id: z.string(), ...liveScore })
export type PlayerScore = z.infer<typeof playerScoreSchema>

export const playerResultSchema = z.object({
  ...lineup,
  score: count,
  droppedOut: z.boolean(),             // ausgestiegen, `score` ist dann der letzte bekannte Stand
  result: gameResultSchema.nullable(), // null, wenn ausgestiegen
})
export type PlayerResult = z.infer<typeof playerResultSchema>

export const serverMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('welcome'), playerId: z.string(), protocol: z.int() }),
  z.object({ type: z.literal('pong'), t: z.number(), serverMs: z.number() }),
  z.object({ type: z.literal('room'), ...roomStateSchema.shape }),
  z.object({ type: z.literal('load') }),
  z.object({ type: z.literal('startAt'), serverMs: z.number() }), // gleiche Uhr wie in `pong`
  z.object({ type: z.literal('scores'), players: z.array(playerScoreSchema) }),
  z.object({
    type: z.literal('results'),
    players: z.array(playerResultSchema),
    teams: z.array(z.object({ team, score: count })),
    winner: z.union([team, z.literal('draw')]).nullable(), // Team, das gewonnen hat, null in der Band
  }),
  z.object({ type: z.literal('error'), code: z.enum(ERROR_CODES) }),
])
export type ServerMessage = z.infer<typeof serverMessageSchema>
