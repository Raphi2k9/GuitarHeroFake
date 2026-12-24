import { AdditiveBlending, Color, Mesh, MeshBasicMaterial, MeshLambertMaterial } from 'three'
import { NOTE_HELD, NOTE_HIT, NOTE_MISSED, type Chart, type Track } from '../../shared/types'
import { LANE_COLORS, OPEN_COLOR } from '../ui/lanes'
import { Batch } from './batch'
import { createBoard } from './board'
import type { Highway } from './index'
import { AHEAD, BEHIND, firstAt, laneX, unitsPerMs, zAt } from './layout'
import { LANE_SHAPES, STAR, bar, ring, solid } from './shapes'

const LANES = 5
const OPEN = 5 // Leersaite: zählt hier als sechste Form, quer über alle Spuren
const OPEN_LANES = [OPEN]
const FLASH_MS = 180

const COLORS = [...LANE_COLORS, OPEN_COLOR].map((hex) => new Color(hex))
const WHITE = new Color(0xffffff)
const TAP_BODY = new Color(0xe9e2ff)
const STAR_COLOR = new Color(0x9ff6ff)
const MISSED = new Color(0x2b2440)
const MISSED_TAIL = new Color(0x1f1933)

export function createGuitarHighway(
  canvas: HTMLCanvasElement, track: Track, chart: Chart, noteSpeed: number,
): Highway {
  const { notes } = track
  const board = createBoard(canvas, chart.beats, LANES, noteSpeed)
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
    const light = new Mesh(solid(shape, 0.72, 0.07), new MeshBasicMaterial())
    for (const mesh of [base, rim, light]) {
      mesh.position.x = laneX(lane, LANES)
      scene.add(mesh)
    }
    return { color, light: light.material }
  })
  const flashes = COLORS.map((color, form) => {
    const shape = LANE_SHAPES[form]
    const material = new MeshBasicMaterial({
      color: color.clone().lerp(WHITE, 0.5), transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false,
    })
    const mesh = new Mesh(shape ? solid(shape, 1.1, 0.02) : bar(LANES, 0.02, 0.5), material)
    mesh.position.set(form === OPEN ? 0 : laneX(form, LANES), 0.11, 0)
    scene.add(mesh)
    return { mesh, material, startMs: -Infinity, sustained: false }
  })

  return {
    render({ timeMs, held, noteStates, events }) {
      for (const flash of flashes) flash.sustained = false
      for (const event of events) {
        if (event.type !== 'hit') continue
        const { lanes } = notes[event.noteIndex]!
        for (const form of lanes.length ? lanes : OPEN_LANES) flashes[form]!.startMs = event.timeMs
      }

      for (const { body, core, tail } of forms) {
        body.begin()
        core.begin()
        tail.begin()
      }
      stars.begin()
      const perMs = unitsPerMs(noteSpeed)
      const behindMs = BEHIND / perMs
      for (let i = firstAt(notes, timeMs - behindMs - longestMs); i < notes.length; i++) {
        const note = notes[i]!
        if (note.timeMs > timeMs + AHEAD / perMs) break
        const state = noteStates[i]
        if (state === NOTE_HIT || note.timeMs + note.durationMs < timeMs - behindMs) continue
        const missed = state === NOTE_MISSED
        const z = zAt(note.timeMs, timeMs, noteSpeed)
        const near = Math.min(state === NOTE_HELD ? 0 : z, BEHIND)
        const far = Math.max(zAt(note.timeMs + note.durationMs, timeMs, noteSpeed), -AHEAD)
        const lanes = note.lanes.length ? note.lanes : OPEN_LANES
        for (const lane of lanes) {
          const form = forms[lane]!
          if (note.durationMs > 0 && near > far) {
            const width = form.tailWidth * (state === NOTE_HELD ? 1.5 : 1)
            form.tail.add(form.x, 0.01, (near + far) / 2, width, 1, near - far, missed ? MISSED_TAIL : form.color)
          }
          if (state === NOTE_HELD) {
            flashes[lane]!.sustained = true
            continue
          }
          if (z > BEHIND) continue
          const tap = note.kind === 'tap'
          form.body.add(form.x, 0.05, z, 1, 1, 1, missed ? MISSED : tap ? TAP_BODY : form.color)
          if (note.kind !== 'strum') form.core.add(form.x, 0.05, z, 1, 1, 1, missed ? MISSED_TAIL : tap ? form.color : WHITE)
          if (note.starPhrase !== null) stars.add(form.x, 0.02, z, 1, 1, 1, missed ? MISSED_TAIL : STAR_COLOR)
        }
      }
      for (const { body, core, tail } of forms) {
        body.end()
        core.end()
        tail.end()
      }
      stars.end()

      for (let lane = 0; lane < LANES; lane++) {
        const key = keys[lane]!
        key.light.color.copy(key.color).multiplyScalar(held[lane] ? 1 : 0.12)
      }
      for (const flash of flashes) {
        // Nach einem Sprung zurück ist das Alter negativ, dann gibt es kein Aufblitzen.
        const age = (timeMs - flash.startMs) / FLASH_MS
        const burst = age >= 0 && age < 1 ? 1 - age : 0
        flash.material.opacity = Math.max(burst, flash.sustained ? 0.45 : 0)
        flash.mesh.visible = flash.material.opacity > 0
        const size = 1 + (burst > 0 ? age * 0.7 : 0)
        flash.mesh.scale.set(flash === flashes[OPEN] ? 1 : size, 1, size)
      }
      board.render(timeMs)
    },
    resize: board.resize,
    dispose: board.dispose,
  }
}
