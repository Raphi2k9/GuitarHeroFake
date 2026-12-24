import { AdditiveBlending, Mesh, MeshBasicMaterial, type BufferGeometry, type Color } from 'three'
import { WHITE } from './styles'

const FLASH_MS = 180

/** Aufblitzen an der Trefferlinie. `grow` = wie stark es dabei wächst. */
export class Flash {
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>
  sustained = false
  private startMs = -Infinity
  private readonly grow: number

  constructor(geometry: BufferGeometry, color: Color, x: number, grow: number) {
    this.mesh = new Mesh(geometry, new MeshBasicMaterial({
      color: color.clone().lerp(WHITE, 0.5), transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false,
    }))
    this.mesh.position.set(x, 0.11, 0)
    this.grow = grow
  }

  hit(timeMs: number): void { this.startMs = timeMs }

  update(timeMs: number): void {
    // Nach einem Sprung zurück ist das Alter negativ, dann gibt es kein Aufblitzen.
    const age = (timeMs - this.startMs) / FLASH_MS
    const burst = age >= 0 && age < 1 ? 1 - age : 0
    const { material, scale } = this.mesh
    material.opacity = Math.max(burst, this.sustained ? 0.45 : 0)
    this.mesh.visible = material.opacity > 0
    const size = burst > 0 ? 1 + age * this.grow : 1
    scale.set(size, 1, size)
  }
}
