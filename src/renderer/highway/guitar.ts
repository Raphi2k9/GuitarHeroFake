import { Color, Mesh, MeshBasicMaterial, MeshLambertMaterial } from 'three'
import { NOTE_HELD, NOTE_HIT, NOTE_MISSED, type Chart, type Track } from '../../shared/types'
import { LANE_COLORS, OPEN_COLOR } from '../ui/lanes'
import { Batch } from './batch'
import { createBoard, type BoardOptions } from './board'
import { Flash } from './flash'
import type { Highway } from './index'
import { AHEAD, BEHIND, firstAt, laneX, unitsPerMs, zAt } from './layout'
import { LANE_SHAPES, STAR, bar, ring, solid } from './shapes'
import { MISSED, MISSED_DARK, STAR_COLOR, STYLES, WHITE } from './styles'

const LANES = STYLES.guitar.laneCount
const OPEN = 5 // Leersaite: zählt hier als sechste Form, quer über alle Spuren
const OPEN_LANES = [OPEN]

const COLORS = [...LANE_COLORS, OPEN_COLOR].map((hex) => new Color(hex))
const TAP_BODY = new Color(0xe9e2ff)

export function createGuitarHighway(
  canvas: HTMLCanvasElement, track: Track, chart: Chart, options: BoardOptions,
): Highway {
  const { notes } = track
  const { noteSpeed } = options
  const style = STYLES[track.instrument]
  const collarColor = new Color(style.collar)
  const board = createBoard(canvas, chart.beats, style, options)
  const { scene } = board
  const longestMs = notes.reduce((longest, note) => Math.max(longest, note.durationMs), 0)

  const noteMaterial = new MeshLambertMaterial()
  const glowMaterial = new MeshBasicMaterial()
  const add = (batch: Batch) => {
    scene.add(batch.mesh)
    return batch
  }
  // Pro Form eine Lage Körper, Kerne und Schweife. Mehr Platz als Noten in der Spur braucht keine davon.
  const forms = COLORS.map((color, form) => {
    const capacity = notes.filter((note) => (form === OPEN ? note.lanes.length === 0 : note.lanes.includes(form))).length
    const shape = LANE_SHAPES[form]
    return {
      color,
      x: form === OPEN ? 0 : laneX(form, LANES),
      tailWidth: form === OPEN ? 1.2 : 0.2,
      body: add(new Batch(shape ? solid(shape, 1, 0.2, 0.05) : bar(4.9, 0.14, 0.3), noteMaterial, capacity, color)),
      collar: add(new Batch(shape ? solid(shape, 1.16, 0.1) : bar(LANES, 0.08, 0.4), noteMaterial, capacity, color)),
      core: add(new Batch(shape ? solid(shape, 0.6, 0.24) : bar(4.5, 0.18, 0.13), glowMaterial, capacity, color)),
      tail: add(new Batch(bar(1, 0.03, 1), glowMaterial, capacity, color)),
    }
  })
  const stars = add(new Batch(solid(STAR, 1, 0.05), glowMaterial, notes.reduce((sum, note) => sum + (note.lanes.length || 1), 0), WHITE))

  const strikeLine = new Mesh(bar(LANES, 0.02, 0.07), new MeshBasicMaterial({ color: 0xf2e6ff }))
  strikeLine.position.y = 0.03 // über den Schweifen
  scene.add(strikeLine)
  const keys = LANE_SHAPES.map((shape, lane) => {
    const color = COLORS[lane]!
    const base = new Mesh(solid(shape, 1, 0.06), new MeshBasicMaterial({ color: 0x0d0620 }))
    const rim = new Mesh(ring(shape, 1.12, 0.86, 0.1), new MeshBasicMaterial({ color }))
    const collar = new Mesh(ring(shape, 1.24, 1.12, 0.07), new MeshBasicMaterial({ color: collarColor }))
    const light = new Mesh(solid(shape, 0.72, 0.07), new MeshBasicMaterial())
    for (const mesh of [base, rim, collar, light]) {
      mesh.position.x = laneX(lane, LANES)
      scene.add(mesh)
    }
    return { color, light: light.material }
  })
  const flashes = COLORS.map((color, form) => {
    const shape = LANE_SHAPES[form]
    return shape ? new Flash(solid(shape, 1.1, 0.02), color, laneX(form, LANES), 0.7) : new Flash(bar(LANES, 0.02, 0.5), color, 0, 0)
  })
  for (const { mesh } of flashes) scene.add(mesh)

  return {
    render({ timeMs, held, noteStates, state, events }) {
      for (const flash of flashes) flash.sustained = false
      for (const event of events) {
        if (event.type !== 'hit') continue
        const { lanes } = notes[event.noteIndex]!
        for (const form of lanes.length ? lanes : OPEN_LANES) {
          flashes[form]!.hit(event.timeMs)
          board.spark(forms[form]!.x, COLORS[form]!, event.timeMs)
        }
      }

      for (const { body, collar, core, tail } of forms) {
        body.begin()
        collar.begin()
        core.begin()
        tail.begin()
      }
      stars.begin()
      const perMs = unitsPerMs(noteSpeed)
      const behindMs = BEHIND / perMs
      for (let i = firstAt(notes, timeMs - behindMs - longestMs); i < notes.length; i++) {
        const note = notes[i]!
        if (note.timeMs > timeMs + AHEAD / perMs) break
        const noteState = noteStates[i]
        if (noteState === NOTE_HIT || note.timeMs + note.durationMs < timeMs - behindMs) continue
        const missed = noteState === NOTE_MISSED
        const z = zAt(note.timeMs, timeMs, noteSpeed)
        const near = Math.min(noteState === NOTE_HELD ? 0 : z, BEHIND)
        const far = Math.max(zAt(note.timeMs + note.durationMs, timeMs, noteSpeed), -AHEAD)
        const lanes = note.lanes.length ? note.lanes : OPEN_LANES
        for (const lane of lanes) {
          const form = forms[lane]!
          if (note.durationMs > 0 && near > far) {
            const width = form.tailWidth * (noteState === NOTE_HELD ? 1.5 : 1)
            form.tail.add(form.x, 0.01, (near + far) / 2, width, 1, near - far, missed ? MISSED_DARK : form.color)
          }
          if (noteState === NOTE_HELD) {
            flashes[lane]!.sustained = true
            continue
          }
          if (z > BEHIND) continue
          const tap = note.kind === 'tap'
          form.collar.add(form.x, 0.03, z, 1, 1, 1, missed ? MISSED_DARK : collarColor)
          form.body.add(form.x, 0.05, z, 1, 1, 1, missed ? MISSED : tap ? TAP_BODY : form.color)
          if (note.kind !== 'strum') form.core.add(form.x, 0.05, z, 1, 1, 1, missed ? MISSED_DARK : tap ? form.color : WHITE)
          if (note.starPhrase !== null) stars.add(form.x, 0.02, z, 1, 1, 1, missed ? MISSED_DARK : STAR_COLOR)
        }
      }
      for (const { body, collar, core, tail } of forms) {
        body.end()
        collar.end()
        core.end()
        tail.end()
      }
      stars.end()

      for (let lane = 0; lane < LANES; lane++) {
        const key = keys[lane]!
        key.light.color.copy(key.color).multiplyScalar(held[lane] ? 1 : 0.12)
      }
      for (const flash of flashes) flash.update(timeMs)
      board.render({ timeMs, state })
    },
    resize: board.resize,
    dispose: board.dispose,
  }
}
