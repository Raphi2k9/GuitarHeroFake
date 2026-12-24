import type { SongMeta } from '../../shared/types'

const DWELL_MS = 500
const FADE_MS = 400
const STEP_MS = 20

/** Spielt das Lied nach kurzem Verweilen an. Der Rückgabewert blendet es wieder aus. */
export function startPreview({ stems, previewStartMs }: SongMeta): () => void {
  // shortcut: Bei getrennten Spuren ist nur eine zu hören, der AudioPlayer müsste alle erst ganz dekodieren.
  const stem = stems.find(({ name }) => name === 'song') ?? stems[0]
  if (!stem) return () => {}
  let audio: HTMLAudioElement | null = null
  let fade: ReturnType<typeof setInterval> | undefined
  let stopped = false

  function fadeTo(target: number, done = () => {}): void {
    clearInterval(fade)
    const step = (target - audio!.volume) / (FADE_MS / STEP_MS)
    let left = FADE_MS / STEP_MS
    fade = setInterval(() => {
      audio!.volume = Math.min(1, Math.max(0, --left > 0 ? audio!.volume + step : target))
      if (left <= 0) { clearInterval(fade); done() }
    }, STEP_MS)
  }

  const dwell = setTimeout(async () => {
    const { volume } = await window.api.getSettings()
    if (stopped) return
    audio = new Audio(stem.url)
    audio.currentTime = previewStartMs / 1000
    audio.volume = 0
    // Eine nicht abspielbare Datei meldet sich erst beim Spielen, hier bleibt es einfach still.
    audio.play().then(() => { if (!stopped) fadeTo(volume.master * volume.music) }, () => {})
  }, DWELL_MS)

  return () => {
    stopped = true
    clearTimeout(dwell)
    if (audio) fadeTo(0, () => audio!.pause())
  }
}
