// Was jede Bahn braucht, egal für welches Instrument: Kamera, Boden, Takt- und Schlaglinien, Größe, Aufräumen.
import {
  BoxGeometry, Color, DirectionalLight, Fog, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial,
  PerspectiveCamera, PlaneGeometry, Scene, WebGLRenderer,
} from 'three'
import type { Chart } from '../../shared/types'
import { Batch } from './batch'
import { AHEAD, BEHIND, firstAt, laneX, unitsPerMs, zAt } from './layout'
import type { BoardStyle } from './styles'

const BACKGROUND = 0x0b0618
const FOV = 50
const LOOK_AT_Z = -3.8

export interface Board {
  scene: Scene
  /** Linien setzen und alles zeichnen. Vorher legt die Bahn-Variante ihre Noten in die Szene. */
  render(timeMs: number): void
  resize(width: number, height: number): void
  dispose(): void
}

export function createBoard(
  canvas: HTMLCanvasElement, beats: Chart['beats'], style: BoardStyle, noteSpeed: number,
): Board {
  const { laneCount, floor, rails } = style
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  const scene = new Scene()
  scene.background = new Color(BACKGROUND)
  scene.fog = new Fog(BACKGROUND, 21, 33) // blendet das ferne Ende der Bahn weich ein
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 60)
  camera.position.set(0, 7.2, 7.6)
  camera.lookAt(0, 0, LOOK_AT_Z)

  const sun = new DirectionalLight(0xffffff, 2.2)
  sun.position.set(-1, 4, 3)
  scene.add(new HemisphereLight(0xffffff, 0x6040a0, 1.6), sun)

  const middleZ = (BEHIND - AHEAD) / 2
  const addStrip = (x: number, y: number, width: number, height: number, color: number) => {
    const strip = new Mesh(new BoxGeometry(width, height, AHEAD + BEHIND), new MeshBasicMaterial({ color }))
    strip.position.set(x, y - height / 2, middleZ)
    scene.add(strip)
  }
  const plank = laneCount / floor.length
  floor.forEach((color, i) => addStrip((i + 0.5) * plank - laneCount / 2, 0, plank, 0.1, color))
  for (let lane = 0; lane < laneCount; lane++) addStrip(laneX(lane, laneCount), 0.004, 0.03, 0.004, style.lane)
  for (let edge = 1; edge < laneCount; edge++) addStrip(laneX(edge, laneCount) - 0.5, 0.002, 0.015, 0.002, style.edge)
  addStrip(-laneCount / 2 - 0.06, 0.14, 0.12, 0.24, rails[0])
  addStrip(laneCount / 2 + 0.06, 0.14, 0.12, 0.24, rails[1])

  const measureColor = new Color(style.measure)
  const beatColor = new Color(style.beat)
  const lines = new Batch(new PlaneGeometry(laneCount, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial(), beats.length, beatColor)
  scene.add(lines.mesh)

  const board: Board = {
    scene,
    render(timeMs) {
      const perMs = unitsPerMs(noteSpeed)
      lines.begin()
      for (let i = firstAt(beats, timeMs - BEHIND / perMs); i < beats.length; i++) {
        const beat = beats[i]!
        if (beat.timeMs > timeMs + AHEAD / perMs) break
        const z = zAt(beat.timeMs, timeMs, noteSpeed)
        lines.add(0, 0.008, z, 1, 1, beat.measureStart ? 0.09 : 0.04, beat.measureStart ? measureColor : beatColor)
      }
      lines.end()
      renderer.render(scene, camera)
    },
    resize(width, height) {
      if (width <= 0 || height <= 0) return // minimiertes Fenster
      renderer.setPixelRatio(window.devicePixelRatio)
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      // Im Hochformat weiter öffnen, damit die Bahn seitlich nicht abgeschnitten wird.
      const half = Math.tan((FOV / 2) * (Math.PI / 180))
      camera.fov = 2 * Math.atan(half * Math.max(1, 1.2 / camera.aspect)) * (180 / Math.PI)
      camera.updateProjectionMatrix()
    },
    dispose() {
      scene.traverse((object) => {
        if (!(object instanceof Mesh)) return
        object.geometry.dispose()
        object.material.dispose()
        if (object instanceof InstancedMesh) object.dispose()
      })
      renderer.dispose()
    },
  }
  board.resize(canvas.clientWidth, canvas.clientHeight)
  return board
}
