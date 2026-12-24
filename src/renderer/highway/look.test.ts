import { expect, test } from 'vitest'
import { FrameWatch } from './glow'
import { MIN_PULSE_GAP_MS, pulseBeats } from './stage'

test('die Bühne pulsiert auch bei schnellen Liedern unter 3× pro Sekunde', () => {
  for (const gap of [150, 250, 399, 400, 500]) {
    const beats = Array.from({ length: 200 }, (_, i) => ({ timeMs: i * gap, measureStart: i % 4 === 0 }))
    const pulses = pulseBeats(beats)
    expect(pulses.length).toBeGreaterThan(10)
    for (let i = 1; i < pulses.length; i++) expect(pulses[i]!.timeMs - pulses[i - 1]!.timeMs).toBeGreaterThanOrEqual(MIN_PULSE_GAP_MS)
  }
  expect(1000 / MIN_PULSE_GAP_MS).toBeLessThan(3)
})

function framesUntilSlow(gapMs: (frame: number) => number): number | null {
  const watch = new FrameWatch()
  let now = 0
  for (let frame = 0; frame < 1000; frame++) if (watch.tick(now += gapMs(frame))) return frame
  return null
}
test('Glow geht nur bei dauerhaft langsamen Bildern aus', () => {
  expect(framesUntilSlow(() => 16.7)).toBe(null)
  expect(framesUntilSlow(() => 6.9)).toBe(null)
  expect(framesUntilSlow((frame) => (frame < 25 ? 60 : 16.7))).toBe(null) // Ruckeln beim Start
  expect(framesUntilSlow((frame) => (frame % 100 === 0 ? 5000 : 16.7))).toBe(null) // Fenster verdeckt
  expect(framesUntilSlow(() => 33)).toBeLessThan(200)
  expect(framesUntilSlow(() => 600)).toBeLessThan(10) // ganz ohne Grafikkarte
})
