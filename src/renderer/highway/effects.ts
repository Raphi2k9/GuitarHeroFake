// Funken und Lichtringe aus festem Vorrat: Pro Treffer entsteht kein neues Objekt.
import { AdditiveBlending, Color, MeshBasicMaterial, OctahedronGeometry, RingGeometry, type Scene } from 'three'
import { Batch } from './batch'

const SPARKS = 240
const SPARKS_PER_HIT = 12
const SPARK_MS = 450
const RINGS = 16
const RING_MS = 300
const GRAVITY = 14 // Spurbreiten pro s²
const NOTHING = new Color(0)

/** Ringpuffer: Der älteste Eintrag wird überschrieben. */
class Pool {
  readonly startMs: Float64Array
  readonly values: Float32Array
  private next = 0
  private readonly size: number

  constructor(count: number, size: number) {
    this.startMs = new Float64Array(count).fill(-Infinity)
    this.values = new Float32Array(count * size)
    this.size = size
  }

  add(timeMs: number): number {
    const index = this.next
    this.next = (index + 1) % this.startMs.length
    this.startMs[index] = timeMs
    return index * this.size
  }
}

export function createEffects(scene: Scene) {
  // Verblassen heißt hier dunkler werden: Bei additivem Mischen ist Schwarz unsichtbar.
  const material = new MeshBasicMaterial({ blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false })
  const sparks = new Batch(new OctahedronGeometry(0.07), material, SPARKS, NOTHING)
  const rings = new Batch(new RingGeometry(0.46, 0.56, 32).rotateX(-Math.PI / 2), material, RINGS, NOTHING)
  scene.add(sparks.mesh, rings.mesh)
  const sparkPool = new Pool(SPARKS, 7) // x, vx, vy, vz, r, g, b
  const ringPool = new Pool(RINGS, 4) // x, r, g, b
  const color = new Color()

  return {
    hit(x: number, { r, g, b }: Color, timeMs: number): void {
      ringPool.values.set([x, r, g, b], ringPool.add(timeMs))
      for (let i = 0; i < SPARKS_PER_HIT; i++) {
        const angle = Math.random() * Math.PI * 2
        const speed = 1 + Math.random() * 2.5
        sparkPool.values.set([x, Math.cos(angle) * speed, 3 + Math.random() * 3, Math.sin(angle) * speed, r, g, b], sparkPool.add(timeMs))
      }
    },
    update(timeMs: number): void {
      sparks.begin()
      for (let i = 0; i < SPARKS; i++) {
        const age = timeMs - sparkPool.startMs[i]!
        if (!(age >= 0 && age < SPARK_MS)) continue // auch nach einem Sprung zurück
        const at = i * 7
        const [v, seconds, left] = [sparkPool.values, age / 1000, 1 - age / SPARK_MS]
        color.setRGB(v[at + 4]!, v[at + 5]!, v[at + 6]!).multiplyScalar(left)
        sparks.add(
          v[at]! + v[at + 1]! * seconds, 0.2 + v[at + 2]! * seconds - GRAVITY / 2 * seconds ** 2, v[at + 3]! * seconds,
          left, left, left, color,
        )
      }
      sparks.end()
      rings.begin()
      for (let i = 0; i < RINGS; i++) {
        const age = (timeMs - ringPool.startMs[i]!) / RING_MS
        if (!(age >= 0 && age < 1)) continue
        const at = i * 4
        const v = ringPool.values
        color.setRGB(v[at + 1]!, v[at + 2]!, v[at + 3]!).multiplyScalar((1 - age) * 0.8)
        rings.add(v[at]!, 0.2, 0, 1 + age * 1.2, 1, 1 + age * 1.2, color)
      }
      rings.end()
    },
  }
}
