// Was jede Bahn braucht, egal für welches Instrument: Kamera, Boden, Takt- und Schlaglinien, Größe, Aufräumen.
import {
  AdditiveBlending, BoxGeometry, Color, DirectionalLight, Fog, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial,
  PerspectiveCamera, PlaneGeometry, Scene, WebGLRenderer,
} from 'three'
import type { Chart, EngineState } from '../../shared/types'
import { Batch } from './batch'
import { createEffects } from './effects'
import { createGlow, FrameWatch } from './glow'
import { AHEAD, BEHIND, firstAt, laneX, unitsPerMs, zAt } from './layout'
import { createStage } from './stage'
import { STAR_BLUE, WHITE, type BoardStyle } from './styles'

const BACKGROUND = 0x0b0618
const FOV = 50
const LOOK_AT_Z = -3.8
const COMBO_STEPS = [10, 20, 30]
const COMBO_FLASH_MS = 500
const STAR_FADE_MS = 300
const WAVE_MS = 600

export interface BoardOptions { noteSpeed: number; reduceEffects: boolean }
export interface BoardFrame { timeMs: number; state: EngineState }

export interface Board {
  scene: Scene
  /** Linien setzen und alles zeichnen. Vorher legt die Bahn-Variante ihre Noten in die Szene. */
  render(frame: BoardFrame): void
  /** Funken und Lichtring auf der Trefferlinie */
  spark(x: number, color: Color, timeMs: number): void
  resize(width: number, height: number): void
  dispose(): void
}

export function createBoard(
  canvas: HTMLCanvasElement, beats: Chart['beats'], style: BoardStyle, { noteSpeed, reduceEffects }: BoardOptions,
): Board {
  const { laneCount, floor, rails } = style
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  const scene = new Scene()
  scene.fog = new Fog(BACKGROUND, 21, 33) // blendet das ferne Ende der Bahn weich ein
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 60)
  camera.position.set(0, 7.2, 7.6)
  camera.lookAt(0, 0, LOOK_AT_Z)

  const sun = new DirectionalLight(0xffffff, 2.2)
  sun.position.set(-1, 4, 3)
  scene.add(new HemisphereLight(0xffffff, 0x6040a0, 1.6), sun)

  const middleZ = (BEHIND - AHEAD) / 2
  /** Alles, was Star Power blau färbt. */
  const tinted: { material: MeshBasicMaterial; color: Color; strength: number }[] = []
  const addStrip = (x: number, y: number, width: number, height: number, color: number, strength = 0.1) => {
    const strip = new Mesh(new BoxGeometry(width, height, AHEAD + BEHIND), new MeshBasicMaterial({ color }))
    strip.position.set(x, y - height / 2, middleZ)
    scene.add(strip)
    tinted.push({ material: strip.material, color: new Color(color), strength })
  }
  const plank = laneCount / floor.length
  floor.forEach((color, i) => addStrip((i + 0.5) * plank - laneCount / 2, 0, plank, 0.1, color))
  for (let lane = 0; lane < laneCount; lane++) addStrip(laneX(lane, laneCount), 0.004, 0.03, 0.004, style.lane, 0.6)
  for (let edge = 1; edge < laneCount; edge++) addStrip(laneX(edge, laneCount) - 0.5, 0.002, 0.015, 0.002, style.edge)
  addStrip(-laneCount / 2 - 0.06, 0.14, 0.12, 0.24, rails[0], 1)
  addStrip(laneCount / 2 + 0.06, 0.14, 0.12, 0.24, rails[1], 1)

  const measureColor = new Color(style.measure)
  const beatColor = new Color(style.beat)
  const lines = new Batch(new PlaneGeometry(laneCount, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial(), beats.length, beatColor)
  scene.add(lines.mesh)

  const stage = createStage(beats, reduceEffects)
  scene.add(stage.mesh)
  const effects = reduceEffects ? null : createEffects(scene)
  // Lichtwelle über die Bahn: beim Start von Star Power nach vorn, am Ende zurück.
  const wave = new Mesh(new PlaneGeometry(laneCount, 1.6).rotateX(-Math.PI / 2), new MeshBasicMaterial({
    color: STAR_BLUE, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false,
  }))
  wave.position.y = 0.02
  scene.add(wave)
  let glow = reduceEffects ? null : createGlow(renderer, scene, camera)
  const watch = new FrameWatch()
  const size = { width: 0, height: 0 }

  let comboFlashMs = -Infinity
  let lastCombo = 0
  let starMs = -Infinity // letzter Wechsel von Star Power
  let starOn = false
  /** 1 = gerade eben, 0 = vorbei oder nach einem Sprung zurück */
  const fresh = (sinceMs: number, timeMs: number, lengthMs: number) => {
    const age = (timeMs - sinceMs) / lengthMs
    return age >= 0 && age < 1 ? 1 - age : 0
  }

  function light({ timeMs, state }: BoardFrame): void {
    if (state.combo > lastCombo && COMBO_STEPS.some((step) => lastCombo < step && state.combo >= step)) comboFlashMs = timeMs
    lastCombo = state.combo
    if (state.starPowerActive !== starOn) {
      starOn = state.starPowerActive
      starMs = timeMs
    }
    const change = fresh(starMs, timeMs, STAR_FADE_MS)
    const star = starOn ? 1 - change : change
    const flash = reduceEffects ? 0 : Math.max(fresh(comboFlashMs, timeMs, COMBO_FLASH_MS), fresh(starMs, timeMs, WAVE_MS) * 0.8)
    for (const { material, color, strength } of tinted) {
      material.color.copy(color).lerp(STAR_BLUE, star * strength)
      if (strength === 1) material.color.lerp(WHITE, flash * 0.6)
    }
    const waveLeft = reduceEffects ? 0 : fresh(starMs, timeMs, WAVE_MS)
    wave.visible = waveLeft > 0
    wave.material.opacity = waveLeft * 0.8
    wave.position.z = -AHEAD * (starOn ? 1 - waveLeft : waveLeft)
    stage.update({ timeMs, star, flash })
    effects?.update(timeMs)
  }

  const board: Board = {
    scene,
    spark(x, color, timeMs) { effects?.hit(x, color, timeMs) },
    render(frame) {
      const { timeMs } = frame
      light(frame)
      const perMs = unitsPerMs(noteSpeed)
      lines.begin()
      for (let i = firstAt(beats, timeMs - BEHIND / perMs); i < beats.length; i++) {
        const beat = beats[i]!
        if (beat.timeMs > timeMs + AHEAD / perMs) break
        const z = zAt(beat.timeMs, timeMs, noteSpeed)
        lines.add(0, 0.008, z, 1, 1, beat.measureStart ? 0.09 : 0.04, beat.measureStart ? measureColor : beatColor)
      }
      lines.end()
      if (glow && watch.tick(performance.now())) {
        console.info('Glow abgeschaltet, die Grafik ist zu langsam')
        glow.dispose()
        glow = null
        renderer.setSize(size.width, size.height, false)
      }
      if (glow) glow.render()
      else renderer.render(scene, camera)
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
      stage.resize(camera.aspect)
      Object.assign(size, { width, height })
      glow?.resize(width, height)
    },
    dispose() {
      scene.traverse((object) => {
        if (!(object instanceof Mesh)) return
        object.geometry.dispose()
        object.material.dispose()
        if (object instanceof InstancedMesh) object.dispose()
      })
      glow?.dispose()
      renderer.dispose()
      renderer.forceContextLoss() // sonst bleibt der Kontext bis zur Speicherbereinigung offen, der Browser erlaubt nur 16
    },
  }
  board.resize(canvas.clientWidth, canvas.clientHeight)
  return board
}
