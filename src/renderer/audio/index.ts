import type { Settings, Stem, StemName } from '../../shared/types'
import { t } from '../i18n'
import { songTimeAtContext, sourceStart, trackOutput, type Anchor, type OutputClock } from './clock'

/** Erzeugte Spur mit einem kurzen Klick zu jeder Zeit, läuft über dieselbe Uhr wie Musik. */
export interface ClickTrack { name: StemName; clicksMs: readonly number[] }

export interface AudioPlayer {
  load(stems: readonly (Stem | ClickTrack)[]): Promise<void>
  /** atPerfMs: geplanter Start als performance.now()-Zeit (Online). */
  play(fromMs?: number, atPerfMs?: number): void
  pause(): void
  /** Aktuell hörbare Liedzeit, vor dem Start negativ. */
  readonly timeMs: number
  songTimeAt(perfMs: number): number
  setStemGain(stem: StemName, gain: number): void
  setVolume(volume: Settings['volume']): void
  setRate(rate: number): void
  playEffect(name: 'miss' | 'click' | 'starPower'): void
  onEnded(cb: () => void): () => void
  dispose(): void
}

// Vorlauf, damit alle Spuren sicher im selben Moment starten.
const LEAD_MS = 20
// Vorher liefert getOutputTimestamp() noch keine brauchbaren Werte.
const READY_SECONDS = 0.1

const EFFECTS = {
  miss: { type: 'sawtooth', fromHz: 150, toHz: 90, seconds: 0.12 },
  click: { type: 'square', fromHz: 1500, toHz: 1500, seconds: 0.03 },
  starPower: { type: 'triangle', fromHz: 300, toHz: 1200, seconds: 0.6 },
} as const

export function createAudioPlayer(): AudioPlayer {
  const context = new AudioContext()
  const addGain = (target: AudioNode) => {
    const node = context.createGain()
    node.connect(target)
    return node
  }
  const master = addGain(context.destination)
  const music = addGain(master)
  const effects = addGain(master)
  const stemGains = new Map<StemName, GainNode>()
  const endedCallbacks = new Set<() => void>()

  let stems: { name: StemName; buffer: AudioBuffer }[] = []
  let sources: AudioBufferSourceNode[] = []
  let anchors: [Anchor, ...Anchor[]] = [{ contextMs: 0, songMs: 0, rate: 0 }]
  let musicFromMs = 0
  let rate = 1
  let clock: OutputClock | null = null
  let lastTimeMs = -Infinity
  let loadId = 0
  let disposed = false

  function outputOffsetMs(): number {
    const { contextTime = 0, performanceTime = 0 } = context.getOutputTimestamp()
    if (contextTime < READY_SECONDS) return context.currentTime * 1000 - performance.now()
    clock = trackOutput(clock, contextTime * 1000, performanceTime)
    return clock.offsetMs
  }
  const songTimeAt = (perfMs: number) => songTimeAtContext(anchors, perfMs + outputOffsetMs())
  const currentTimeMs = () => (lastTimeMs = Math.max(lastTimeMs, songTimeAt(performance.now())))
  const earliestStartMs = () => context.currentTime * 1000 + LEAD_MS

  // Ein kurzer Übergang statt eines Sprungs, sonst knackt es.
  const setGain = (node: GainNode, value: number) => node.gain.setTargetAtTime(value, context.currentTime, 0.01)
  function stemGain(name: StemName): GainNode {
    let node = stemGains.get(name)
    if (!node) stemGains.set(name, node = addGain(music))
    return node
  }

  function stopSources(atMs = 0): void {
    for (const source of sources) {
      source.onended = null
      source.stop(atMs / 1000)
    }
    sources = []
  }
  function startSources(anchor: Anchor, earliestMs: number): void {
    const { whenMs, offsetMs } = sourceStart(anchor, musicFromMs, earliestMs)
    sources = stems.map(({ name, buffer }) => {
      const source = context.createBufferSource()
      source.buffer = buffer
      // shortcut: Bei weniger Tempo klingt die Musik auch tiefer, signalsmith-stretch einbauen, falls das beim Üben stört.
      source.playbackRate.value = anchor.rate
      source.connect(stemGain(name))
      source.start(whenMs / 1000, offsetMs / 1000)
      return source
    })
    const longestMs = Math.max(...stems.map(({ buffer }) => buffer.duration))
    const last = sources.find(({ buffer }) => buffer?.duration === longestMs)
    if (last) last.onended = () => { for (const callback of [...endedCallbacks]) callback() }
  }

  function renderClicks(clicksMs: readonly number[]): AudioBuffer {
    const { fromHz, seconds } = EFFECTS.click
    const { sampleRate } = context
    const length = Math.round(seconds * sampleRate)
    const buffer = context.createBuffer(1, Math.ceil(Math.max(...clicksMs) / 1000 * sampleRate) + length, sampleRate)
    const samples = buffer.getChannelData(0)
    for (const ms of clicksMs) {
      const start = Math.round(ms / 1000 * sampleRate)
      for (let i = 0; i < length; i++) samples[start + i] = 0.5 * (1 - i / length) * Math.sin(2 * Math.PI * fromHz * i / sampleRate)
    }
    return buffer
  }

  async function decode(stem: Stem | ClickTrack): Promise<AudioBuffer> {
    if ('clicksMs' in stem) return renderClicks(stem.clicksMs)
    const { url } = stem
    try {
      const response = await fetch(url)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return await context.decodeAudioData(await response.arrayBuffer())
    } catch (cause) {
      throw new Error(`${t('audio.unreadable')} ${decodeURIComponent(url.split('/').at(-1)!)}`, { cause })
    }
  }

  return {
    async load(next) {
      const id = ++loadId
      stopSources()
      stems = []
      anchors = [{ contextMs: 0, songMs: 0, rate: 0 }]
      lastTimeMs = -Infinity
      let buffers: AudioBuffer[]
      try {
        buffers = await Promise.all(next.map(decode))
        const deadlineMs = performance.now() + 1000
        while (context.getOutputTimestamp().contextTime! < READY_SECONDS && performance.now() < deadlineMs) {
          await new Promise((resolve) => setTimeout(resolve, 10))
        }
      } catch (error) {
        if (id !== loadId) return // überholt oder geschlossen, der Fehler interessiert niemanden mehr
        throw error
      }
      if (id === loadId) stems = next.map(({ name }, i) => ({ name, buffer: buffers[i]! }))
    },
    play(fromMs = currentTimeMs(), atPerfMs) {
      stopSources()
      const earliestMs = earliestStartMs()
      const contextMs = atPerfMs === undefined ? earliestMs : atPerfMs + outputOffsetMs()
      const start: Anchor = { contextMs, songMs: fromMs, rate }
      // Ohne geplanten Start steht die Zeit bei fromMs, bis der Ton wirklich zu hören ist.
      anchors = atPerfMs === undefined ? [{ contextMs: 0, songMs: fromMs, rate: 0 }, start] : [start]
      musicFromMs = Math.max(0, fromMs)
      lastTimeMs = -Infinity
      startSources(start, earliestMs)
    },
    pause() {
      const songMs = currentTimeMs()
      anchors.push({ contextMs: performance.now() + outputOffsetMs(), songMs, rate: 0 })
      stopSources()
    },
    get timeMs() { return currentTimeMs() },
    songTimeAt,
    setStemGain(stem, gain) { setGain(stemGain(stem), gain) },
    setVolume(volume) {
      setGain(master, volume.master)
      setGain(music, volume.music)
      setGain(effects, volume.effects)
    },
    setRate(next) {
      if (next === rate) return
      rate = next
      if (anchors.at(-1)!.rate === 0) return // angehalten, gilt ab dem nächsten play()
      const contextMs = earliestStartMs()
      const anchor: Anchor = { contextMs, songMs: songTimeAtContext(anchors, contextMs), rate }
      anchors.push(anchor)
      stopSources(contextMs)
      startSources(anchor, contextMs)
    },
    playEffect(name) {
      const { type, fromHz, toHz, seconds } = EFFECTS[name]
      const now = context.currentTime
      const envelope = addGain(effects)
      envelope.gain.setValueAtTime(0.3, now)
      envelope.gain.exponentialRampToValueAtTime(0.001, now + seconds)
      const oscillator = context.createOscillator()
      oscillator.type = type
      oscillator.frequency.setValueAtTime(fromHz, now)
      oscillator.frequency.exponentialRampToValueAtTime(toHz, now + seconds)
      oscillator.connect(envelope)
      oscillator.onended = () => envelope.disconnect()
      oscillator.start(now)
      oscillator.stop(now + seconds)
    },
    onEnded(callback) {
      endedCallbacks.add(callback)
      return () => { endedCallbacks.delete(callback) }
    },
    dispose() {
      if (disposed) return
      disposed = true
      loadId++
      stopSources()
      stems = []
      endedCallbacks.clear()
      void context.close()
    },
  }
}
