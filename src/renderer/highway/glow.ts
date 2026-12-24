import { HalfFloatType, Vector2, WebGLRenderTarget, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'

const STRENGTH = 0.22
const RADIUS = 0.45
/** Nur Helles leuchtet, sonst verschwimmen die Noten. */
const THRESHOLD = 0.75

export function createGlow(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
  const composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }))
  const passes = [new RenderPass(scene, camera), new UnrealBloomPass(new Vector2(1, 1), STRENGTH, RADIUS, THRESHOLD), new OutputPass()]
  for (const pass of passes) composer.addPass(pass)
  return {
    render: () => composer.render(),
    resize(width: number, height: number): void {
      composer.setPixelRatio(renderer.getPixelRatio())
      composer.setSize(width, height)
    },
    dispose(): void {
      for (const pass of passes) pass.dispose()
      composer.dispose()
    },
  }
}

const WARMUP_MS = 1500
const WINDOW_MS = 1500
const SLOW_MS = 22
const LONG_MS = 250

/** Meldet true, wenn die Bilder über längere Zeit zu langsam kommen (unter etwa 45 FPS). */
export class FrameWatch {
  private lastMs: number | null = null
  private wasLong = false
  private sumMs = 0
  private count = 0
  /** Am Anfang ruckelt es durch Laden und Übersetzen der Shader. */
  private warm = false

  tick(nowMs: number): boolean {
    const gapMs = nowMs - (this.lastMs ?? nowMs)
    this.lastMs = nowMs
    // Eine einzelne lange Pause heißt: Fenster war verdeckt. Mehrere hintereinander: Grafik ist sehr langsam.
    const isLong = gapMs > LONG_MS
    const ignore = isLong && !this.wasLong
    this.wasLong = isLong
    if (ignore) return false
    this.sumMs += gapMs
    this.count++
    if (this.sumMs < (this.warm ? WINDOW_MS : WARMUP_MS)) return false
    const slow = this.warm && this.sumMs / this.count > SLOW_MS
    this.warm = true
    this.sumMs = this.count = 0
    return slow
  }
}
