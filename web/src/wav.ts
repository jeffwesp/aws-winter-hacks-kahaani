/** Decode any browser-playable audio and re-encode as mono 16-bit PCM WAV at 16 kHz. */
export const RATE = 16000

export async function toWav16k(blob: Blob, trimAt?: number): Promise<{ wav: Blob; seconds: number }> {
  const ctx = new AudioContext()
  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer())
    const duration = Math.min(decoded.duration, trimAt ?? Infinity)
    const frames = Math.max(1, Math.ceil(duration * RATE))
    const off = new OfflineAudioContext(1, frames, RATE)
    const src = off.createBufferSource()
    src.buffer = decoded
    src.connect(off.destination) // mono destination mixes channels down
    src.start()
    const pcm = (await off.startRendering()).getChannelData(0)
    return { wav: encodeWav(pcm), seconds: pcm.length / RATE }
  } finally {
    void ctx.close()
  }
}

/** Locate the longest quiet gap between speech, disregarding the silent lead-in and tail. */
export function quietPoint(audio: AudioBuffer) {
  const pcm = audio.getChannelData(0)
  const size = Math.round(audio.sampleRate / 100) // 10 ms
  const peaks: number[] = []
  let peak = 0
  for (let i = 0; i < pcm.length; i += size) {
    let level = 0
    for (let j = i; j < Math.min(pcm.length, i + size); j++) level = Math.max(level, Math.abs(pcm[j]))
    peaks.push(level)
    peak = Math.max(peak, level)
  }
  let lastSound = -1, best = 19, suggestion = 0
  peaks.forEach((level, i) => {
    if (level <= peak * 0.03) return
    const gap = i - lastSound - 1
    if (gap > best && lastSound >= 80 && i < peaks.length - 50) {
      best = gap
      suggestion = (lastSound + 1 + gap / 2) * 10
    }
    lastSound = i
  })
  return suggestion
}

export function encodeWav(samples: Float32Array): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2)
  const v = new DataView(buf)
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  str(36, 'data'); v.setUint32(40, samples.length * 2, true)
  samples.forEach((s, i) => {
    const c = Math.max(-1, Math.min(1, s))
    v.setInt16(44 + i * 2, c < 0 ? c * 0x8000 : c * 0x7fff, true)
  })
  return new Blob([buf], { type: 'audio/wav' })
}
