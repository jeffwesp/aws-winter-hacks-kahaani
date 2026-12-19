import { useEffect, useRef } from 'react'
import * as sound from './sound'

/** Bars driven by the real analyser on the story player. Flat when nothing is playing. */
export function LiveWave({ bars = 36 }: { bars?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!, ctx = canvas.getContext('2d')!
    let frame = 0, last = 0
    const data = new Uint8Array(512)
    function draw(t: number) {
      frame = requestAnimationFrame(draw)
      if (document.hidden || t - last < 33) return
      last = t
      const { width: w, height: h } = canvas
      ctx.clearRect(0, 0, w, h)
      const an = sound.meter()
      if (an) an.getByteTimeDomainData(data)
      const step = Math.floor(data.length / bars), gap = w / bars
      for (let i = 0; i < bars; i++) {
        let peak = 0
        if (an) for (let j = 0; j < step; j++) peak = Math.max(peak, Math.abs(data[i * step + j] - 128) / 128)
        const bh = Math.max(4, Math.min(h, peak * h * 2.4))
        ctx.fillStyle = peak > .02 ? '#ffd58a' : '#93a9b8'
        ctx.globalAlpha = peak > .02 ? .95 : .4
        ctx.beginPath(); ctx.roundRect(i * gap + gap * .2, (h - bh) / 2, gap * .6, bh, gap * .3); ctx.fill()
      }
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [bars])
  return <canvas ref={ref} className="livewave" width={540} height={96} aria-hidden="true" />
}
