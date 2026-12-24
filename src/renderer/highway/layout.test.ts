import { expect, test } from 'vitest'
import { padDip } from './drums'
import { AHEAD, firstAt, laneX, unitsPerMs, zAt } from './layout'

test('bei exakt timeMs einer Note liegt ihre Mitte auf der Trefferlinie', () => {
  for (const noteSpeed of [1, 5, 10]) {
    for (const timeMs of [0, 2000, 123456.789]) expect(zAt(timeMs, timeMs, noteSpeed)).toBe(0)
  }
})

test('Noten kommen von vorn und die Position hängt nur von der Zeit ab', () => {
  expect(zAt(2000, 1000, 5)).toBeCloseTo(-19)
  expect(zAt(2000, 2100, 5)).toBeCloseTo(1.9)
  expect(AHEAD / unitsPerMs(1)).toBeGreaterThan(AHEAD / unitsPerMs(10))
})

test('Spuren liegen mittig und gleich weit auseinander', () => {
  expect([0, 1, 2, 3, 4].map((lane) => laneX(lane, 5))).toEqual([-2, -1, 0, 1, 2])
  expect([0, 1, 2, 3].map((lane) => laneX(lane, 4))).toEqual([-1.5, -0.5, 0.5, 1.5])
})

test('firstAt findet den ersten Eintrag ab einer Zeit', () => {
  const items = [0, 500, 500, 1000].map((timeMs) => ({ timeMs }))
  expect([-1, 0, 1, 500, 1000, 1001].map((ms) => firstAt(items, ms))).toEqual([0, 0, 1, 1, 3, 4])
  expect(firstAt([], 0)).toBe(0)
})

test('ein Pad federt nach dem Schlag ein, zurück und kommt zur Ruhe', () => {
  expect(padDip(0)).toBeLessThan(-0.1)
  expect(padDip(100)).toBeGreaterThan(0)
  expect([-1, 401, Infinity].map(padDip)).toEqual([0, 0, 0])
})
