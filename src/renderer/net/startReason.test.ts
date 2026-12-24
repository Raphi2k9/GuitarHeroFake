import { expect, test } from 'vitest'
import type { PlayerState, RoomState } from '../../shared/protocol'
import { startReason } from './startReason'

const player = (name: string, change: Partial<PlayerState> = {}): PlayerState =>
  ({ id: name, name, instrument: 'guitar', difficulty: 'easy', team: 0, ready: true, hasSong: true, ...change })
const room = (players: PlayerState[], change: Partial<RoomState> = {}): RoomState => ({
  code: 'ABCDE', mode: 'band', phase: 'lobby', hostId: 'Alex', rules: { instrument: 'guitar', difficulty: 'easy' },
  song: { songId: 'x', title: 'x', artist: 'x', durationMs: 1 }, players, ...change,
})
const kim = { instrument: 'drums' } as const

test('nennt, auf wen alle warten, zuerst wem das Lied fehlt', () => {
  expect(startReason(room([player('Alex', { ready: false }), player('Kim', { ...kim, ready: false })]))).toBe('Noch nicht bereit: Alex, Kim')
  expect(startReason(room([player('Alex', { ready: false }), player('Kim', { ...kim, hasSong: false })]))).toBe('Das Lied fehlt noch bei: Kim')
})

test('andere Gründe und kein Grund', () => {
  expect(startReason(room([player('Alex')], { song: null }))).toBe('Es ist noch kein Lied ausgewählt.')
  expect(startReason(room([player('Alex')], { mode: 'duel' }))).toBe('Es fehlt noch ein Gegner.')
  expect(startReason(room([player('Alex'), player('Kim')]))).toBe('Ein Instrument ist im selben Team doppelt besetzt.')
  expect(startReason(room([player('Alex'), player('Kim', kim)]))).toBeNull()
})
