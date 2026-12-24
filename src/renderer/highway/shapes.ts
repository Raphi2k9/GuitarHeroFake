// Jede Spur hat eine eigene Form, damit man sie auch ohne Farben unterscheiden kann.
import { BoxGeometry, ExtrudeGeometry, Path, Shape, Vector2, type BufferGeometry } from 'three'

type Outline = [number, number][]

export const circle: Outline = Array.from({ length: 28 }, (_, i) => {
  const angle = (i / 28) * Math.PI * 2
  return [Math.cos(angle) * 0.38, Math.sin(angle) * 0.38]
})
const square: Outline = [[-0.34, -0.34], [0.34, -0.34], [0.34, 0.34], [-0.34, 0.34]]
const triangle: Outline = [[-0.42, -0.36], [0.42, -0.36], [0, 0.4]]
const diamond: Outline = [[0, -0.46], [0.42, 0], [0, 0.46], [-0.42, 0]]
const plus: Outline = [
  [-0.15, -0.4], [0.15, -0.4], [0.15, -0.15], [0.4, -0.15], [0.4, 0.15], [0.15, 0.15],
  [0.15, 0.4], [-0.15, 0.4], [-0.15, 0.15], [-0.4, 0.15], [-0.4, -0.15], [-0.15, -0.15],
]
/** Grün, Rot, Gelb, Blau, Orange. */
export const LANE_SHAPES = [circle, square, triangle, diamond, plus]

export const STAR: Outline = Array.from({ length: 10 }, (_, i) => {
  const angle = (i / 10) * Math.PI * 2 + Math.PI / 2
  const radius = i % 2 === 0 ? 0.6 : 0.34
  return [Math.cos(angle) * radius, Math.sin(angle) * radius]
})

const points = (outline: Outline, scale: number) => outline.map(([x, y]) => new Vector2(x * scale, y * scale))

/** Flach auf der Bahn liegender Körper, Unterseite auf y = 0, Mitte auf x = z = 0. */
function lay(shape: Shape, height: number, bevel: number): BufferGeometry {
  const geometry = new ExtrudeGeometry(shape, {
    depth: height - bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1,
  })
  geometry.rotateX(-Math.PI / 2).center()
  return geometry.translate(0, height / 2, 0)
}

export const solid = (outline: Outline, scale: number, height: number, bevel = 0) =>
  lay(new Shape(points(outline, scale)), height, bevel)

export function ring(outline: Outline, scale: number, hole: number, height: number): BufferGeometry {
  const shape = new Shape(points(outline, scale))
  shape.holes.push(new Path(points(outline, hole)))
  return lay(shape, height, 0)
}

/** Quader mit Unterseite auf y = 0. */
export const bar = (width: number, height: number, depth: number): BufferGeometry =>
  new BoxGeometry(width, height, depth).translate(0, height / 2, 0)
