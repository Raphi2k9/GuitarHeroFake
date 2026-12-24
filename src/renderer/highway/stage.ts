// Synthwave-Kulisse hinter der Bahn: Himmel, Sterne, Sonne und Gitter in einem einzigen Rechteck.
import { Mesh, PlaneGeometry, ShaderMaterial } from 'three'
import type { Chart } from '../../shared/types'
import { firstAt } from './layout'

/** Höchstens 2,5 Pulse pro Sekunde, wegen Epilepsie immer unter 3. */
export const MIN_PULSE_GAP_MS = 400
const PULSE_MS = 350
const GRID_PER_MS = 0.0006

/** Schläge, auf denen die Bühne pulsiert. Bei schnellen Liedern fallen welche weg. */
export function pulseBeats(beats: Chart['beats']): Chart['beats'] {
  let last = -Infinity
  return beats.filter(({ timeMs }) => {
    if (timeMs - last < MIN_PULSE_GAP_MS) return false
    last = timeMs
    return true
  })
}

const fragmentShader = /* glsl */ `
  varying vec2 vPosition;
  uniform float aspect, grid, pulse, star, flash;
  const float HORIZON = 0.62;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float line(float value) {
    float width = fwidth(value);
    return 1.0 - smoothstep(0.0, 1.5 * width + 0.02, abs(fract(value - 0.5) - 0.5));
  }

  void main() {
    vec2 p = vec2(vPosition.x * aspect, vPosition.y);
    vec3 neon = mix(vec3(0.75, 0.04, 0.55), vec3(0.02, 0.45, 1.0), star);
    vec3 color;
    if (p.y > HORIZON) {
      float height = (p.y - HORIZON) / (1.0 - HORIZON);
      color = mix(neon * 0.22, vec3(0.006, 0.002, 0.02), smoothstep(0.0, 0.9, height));
      vec2 cell = floor(p * 45.0);
      float twinkle = step(0.965, hash(cell)) * smoothstep(0.45, 0.0, length(fract(p * 45.0) - 0.5));
      color += twinkle * 0.4 * height;
      float radius = 0.4 + 0.012 * pulse;
      vec2 fromSun = p - vec2(0.0, HORIZON - 0.02);
      float inside = smoothstep(0.004, -0.004, length(fromSun) - radius);
      float up = fromSun.y / radius;
      float stripes = smoothstep(0.0, 0.08, abs(fract(up * 7.0) - 0.5) - 0.32 * (1.0 - up));
      vec3 sun = mix(mix(vec3(1.0, 0.05, 0.4), vec3(1.0, 0.55, 0.08), up), mix(vec3(0.0, 0.25, 1.0), vec3(0.4, 0.95, 1.0), up), star);
      color = mix(color, sun * (0.55 + 0.15 * pulse), inside * stripes);
    } else {
      float depth = HORIZON - p.y;
      vec2 ground = vec2(p.x / depth * 0.7, 0.9 / depth + grid);
      float lines = max(line(ground.x), line(ground.y));
      float fade = smoothstep(0.0, 0.25, depth) * (1.0 - 0.75 * smoothstep(0.3, 1.5, depth));
      color = vec3(0.005, 0.002, 0.016) + neon * lines * fade * (0.22 + 0.12 * pulse);
      color += neon * 0.35 * exp(-depth * 14.0);
    }
    color *= 1.0 + 0.5 * flash;
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`

export interface StageFrame {
  timeMs: number
  /** 0–1: wie stark Star Power gerade färbt */
  star: number
  /** 0–1: kurzes Aufleuchten */
  flash: number
}

export function createStage(beats: Chart['beats'], still: boolean) {
  const pulses = still ? [] : pulseBeats(beats)
  const uniforms = { aspect: { value: 1 }, grid: { value: 0 }, pulse: { value: 0 }, star: { value: 0 }, flash: { value: 0 } }
  const material = new ShaderMaterial({
    uniforms, fragmentShader, depthTest: false, depthWrite: false, fog: false,
    vertexShader: 'varying vec2 vPosition; void main() { vPosition = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }',
  })
  const mesh = new Mesh(new PlaneGeometry(2, 2), material)
  mesh.frustumCulled = false
  mesh.renderOrder = -1
  return {
    mesh,
    update({ timeMs, star, flash }: StageFrame): void {
      const beat = pulses[firstAt(pulses, timeMs + 0.001) - 1]
      const age = beat ? (timeMs - beat.timeMs) / PULSE_MS : 1
      uniforms.pulse.value = Math.max(0, 1 - age) ** 2
      uniforms.grid.value = still ? 0 : (timeMs * GRID_PER_MS) % 1
      uniforms.star.value = star
      uniforms.flash.value = flash
    },
    resize(aspect: number): void { uniforms.aspect.value = aspect },
  }
}
