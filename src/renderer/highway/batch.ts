import { InstancedMesh, type BufferGeometry, type Color, type Material } from 'three'

/** InstancedMesh, das jedes Bild neu gefüllt wird, ohne Objekte zu erzeugen: begin(), add() …, end(). */
export class Batch {
  readonly mesh: InstancedMesh

  constructor(geometry: BufferGeometry, material: Material, capacity: number, color: Color) {
    this.mesh = new InstancedMesh(geometry, material, Math.max(1, capacity))
    this.mesh.setColorAt(0, color) // legt den Farbspeicher an
    this.mesh.frustumCulled = false // die Instanzen bewegen sich, Three.js merkt sich aber die alte Hülle
    this.mesh.instanceMatrix.array.fill(0)
  }

  begin(): void {
    this.mesh.count = 0
  }

  add(x: number, y: number, z: number, scaleX: number, scaleY: number, scaleZ: number, color: Color): void {
    const index = this.mesh.count++
    const matrix = this.mesh.instanceMatrix.array
    const at = index * 16
    matrix[at] = scaleX
    matrix[at + 5] = scaleY
    matrix[at + 10] = scaleZ
    matrix[at + 12] = x
    matrix[at + 13] = y
    matrix[at + 14] = z
    matrix[at + 15] = 1
    this.mesh.setColorAt(index, color)
  }

  end(): void {
    this.mesh.instanceMatrix.needsUpdate = true
    this.mesh.instanceColor!.needsUpdate = true
  }
}
