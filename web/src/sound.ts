/** One shared <audio> element, unlocked by a user tap, so scheduled playback is allowed later. */
const el = new Audio()
el.preload = 'auto'
let unlocked = false
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA='

export const soundEnabled = () => unlocked
export async function enableSound(): Promise<void> {
  el.src = SILENCE
  await el.play().catch(() => undefined)
  el.pause()
  unlocked = true
}
export function load(url: string) { if (el.src !== url) { el.src = url; el.load() } }
export function stop() { el.pause() }
export async function play(from = 0): Promise<boolean> {
  try { el.currentTime = from; await el.play(); return true } catch { return false }
}
export const onEnded = (fn: () => void) => { el.onended = fn }
