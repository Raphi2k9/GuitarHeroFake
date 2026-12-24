import { Color, Mesh, MeshBasicMaterial, MeshLambertMaterial } from 'three'
import { NOTE_HIT, NOTE_MISSED, type Chart, type Track } from '../../shared/types'
import { LANE_COLORS } from '../ui/lanes'
import { Batch } from './batch'
import { createBoard, type BoardOptions } from './board'
import { Flash } from './flash'
import type { Highway } from './index'
import { AHEAD, BEHIND, firstAt, laneX, unitsPerMs, zAt } from './layout'
import { STAR, bar, circle, ring, solid } from './shapes'
import { MISSED, MISSED_DARK, STAR_COLOR, STYLES, WHITE } from './styles'

const KICK = 0
const PADS = 4
// Spur 0 ist die Kick, danach Rot, Gelb, Blau, Grün.
const COLORS = [4, 1, 2, 3, 0].map((index) => new Color(LANE_COLORS[index]!))
const PAD_SCALE = 1.05

/** Wie tief ein Pad `ageMs` nach dem Schlag steht: runter, einmal zurückfedern, Ruhe. */
export function padDip(ageMs: number): number {
  return ageMs < 0 || ageMs > 400 ? 0 : -0.12 * Math.exp(-ageMs / 80) * Math.cos(ageMs / 35)
}

export function createDrumHighway(canvas: HTMLCanvasElement, track: Track, chart: Chart, options: BoardOptions): Highway {
  const { notes } = track
  const { noteSpeed } = options
  const style = STYLES.drums
  const board = createBoard(canvas, chart.beats, style, options)
  const { scene } = board
  const collarColor = new Color(style.collar)

  const noteMaterial = new MeshLambertMaterial()
  const glowMaterial = new MeshBasicMaterial()
  const add = (batch: Batch) => {
    scene.add(batch.mesh)
    return batch
  }
  const kicks = notes.filter(({ lanes }) => lanes[0] === KICK).length
  const pads = notes.length - kicks
  // Die Kick liegt flach unter den Pads, bei gleichzeitigem Schlag schaut sie links und rechts heraus.
  const kickBody = add(new Batch(bar(PADS, 0.07, 0.34), noteMaterial, kicks, WHITE))
  const kickCore = add(new Batch(bar(PADS, 0.08, 0.1), glowMaterial, kicks, WHITE))
  const padCollar = add(new Batch(solid(circle, PAD_SCALE, 0.12), noteMaterial, pads, WHITE))
  const padBody = add(new Batch(solid(circle, PAD_SCALE * 0.86, 0.2, 0.04), noteMaterial, pads, WHITE))
  const stars = add(new Batch(solid(STAR, 1.1, 0.05), glowMaterial, pads, WHITE))
  const batches = [kickBody, kickCore, padCollar, padBody, stars]

  const strikeLine = new Mesh(bar(PADS, 0.03, 0.34), new MeshBasicMaterial())
  strikeLine.position.y = 0.01
  scene.add(strikeLine)
  const keys = COLORS.slice(1).map((color, index) => {
    const skin = new Mesh(solid(circle, 1, 0.08), new MeshBasicMaterial())
    const rim = new Mesh(ring(circle, 1.1, 0.92, 0.12), new MeshBasicMaterial({ color: collarColor }))
    const inner = new Mesh(ring(circle, 0.92, 0.78, 0.11), new MeshBasicMaterial({ color }))
    for (const mesh of [skin, rim, inner]) {
      mesh.position.x = laneX(index, PADS)
      scene.add(mesh)
    }
    return { color, skin, inner }
  })
  const flashes = COLORS.map((color, lane) =>
    lane === KICK ? new Flash(bar(PADS, 0.02, 0.7), color, 0, 0) : new Flash(solid(circle, 1.1, 0.02), color, laneX(lane - 1, PADS), 0.7))
  for (const [lane, { mesh }] of flashes.entries()) {
    mesh.position.y = lane === KICK ? 0.05 : 0.17 // Kick unter den Pads, sonst leuchten sie bei jeder Kick mit
    scene.add(mesh)
  }

  const struckMs = COLORS.map(() => -Infinity)
  const wasHeld = COLORS.map(() => false)

  return {
    render({ timeMs, held, noteStates, state, events }) {
      for (const event of events) {
        if (event.type !== 'hit') continue
        const lane = notes[event.noteIndex]!.lanes[0]!
        flashes[lane]!.hit(event.timeMs)
        struckMs[lane] = event.timeMs
        if (lane !== KICK) board.spark(laneX(lane - 1, PADS), COLORS[lane]!, event.timeMs)
      }
      for (let lane = 0; lane < COLORS.length; lane++) {
        if (held[lane] && !wasHeld[lane]) struckMs[lane] = timeMs
        wasHeld[lane] = held[lane]!
      }

      for (const batch of batches) batch.begin()
      const perMs = unitsPerMs(noteSpeed)
      for (let i = firstAt(notes, timeMs - BEHIND / perMs); i < notes.length; i++) {
        const note = notes[i]!
        if (note.timeMs > timeMs + AHEAD / perMs) break
        if (noteStates[i] === NOTE_HIT) continue
        const missed = noteStates[i] === NOTE_MISSED
        const lane = note.lanes[0]!
        const z = zAt(note.timeMs, timeMs, noteSpeed)
        const star = note.starPhrase !== null
        const color = missed ? MISSED : COLORS[lane]!
        if (lane === KICK) {
          kickBody.add(0, 0.01, z, 1, 1, 1, color)
          kickCore.add(0, 0.01, z, 1, 1, 1, missed ? MISSED_DARK : star ? STAR_COLOR : WHITE)
          continue
        }
        const x = laneX(lane - 1, PADS)
        padCollar.add(x, 0.09, z, 1, 1, 1, missed ? MISSED_DARK : collarColor)
        padBody.add(x, 0.09, z, 1, 1, 1, color)
        if (star) stars.add(x, 0.07, z, 1, 1, 1, missed ? MISSED_DARK : STAR_COLOR)
      }
      for (const batch of batches) batch.end()

      strikeLine.material.color.copy(COLORS[KICK]!).multiplyScalar(held[KICK] ? 1.6 : 0.8)
      for (const [index, { color, skin, inner }] of keys.entries()) {
        const dip = padDip(timeMs - struckMs[index + 1]!)
        skin.position.y = inner.position.y = 0.02 + dip
        skin.material.color.copy(color).multiplyScalar(held[index + 1] ? 0.8 : 0.1)
      }
      for (const flash of flashes) flash.update(timeMs)
      board.render({ timeMs, state })
    },
    resize: board.resize,
    dispose: board.dispose,
  }
}
