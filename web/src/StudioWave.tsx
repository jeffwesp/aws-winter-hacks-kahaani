import { useEffect, useMemo, useRef, useState } from 'react'
import { GripVertical, Lightbulb, Play, Square } from 'lucide-react'
import { useLanguage } from './language'
import { quietPoint } from './wav'

type RangeName = 'preview' | 'ending' | 'full' | 'lead'
const seconds = (ms: number) => (Math.round(ms / 10) / 100).toFixed(2) + 's'

function waveformPath(audio: AudioBuffer) {
  const data = audio.getChannelData(0)
  const bars = 130
  let path = ''
  for (let i = 0; i < bars; i++) {
    let peak = 0
    const end = Math.floor((i + 1) * data.length / bars)
    for (let j = Math.floor(i * data.length / bars); j < end; j++) peak = Math.max(peak, Math.abs(data[j]))
    const height = Math.round(35 * Math.sqrt(peak))
    path += `M${4 * i + 2} ${40 - height}v${2 * height + 0.1}`
  }
  return path
}

/** All ranges share the same original samples. Web Audio stops precisely at the cut. */
export function StudioWave({ audio, split, duration, onCut }: {
  audio: AudioBuffer; split: number; duration: number; onCut: (ms: number) => void
}) {
  const { t } = useLanguage()
  const [playing, setPlaying] = useState<RangeName>()
  const [failed, setFailed] = useState(false)
  const active = useRef<AudioBufferSourceNode | null>(null)
  const ctx = useRef<AudioContext | null>(null)
  const cursor = useRef<HTMLSpanElement>(null)
  const frame = useRef(0)
  const wave = useMemo(() => waveformPath(audio), [audio])
  const suggestion = useMemo(() => quietPoint(audio), [audio])
  const percent = split / duration * 100 + '%'
  const labels = {
    full: t('Play full story', 'पूरी कहानी सुनें'),
    preview: t('Play preview', 'पहला हिस्सा सुनें'),
    ending: t('Play ending', 'अंत सुनें'),
    lead: t('Last 3s of preview', 'पहले हिस्से के आख़िरी 3 सेकंड'),
  }

  function stop() {
    if (active.current) {
      if (active.current.onended) {
        active.current.onended = null
        active.current.stop()
      }
      active.current.disconnect()
      active.current = null
    }
    cancelAnimationFrame(frame.current)
    setPlaying(undefined)
  }

  useEffect(() => stop, [split])
  useEffect(() => () => { void ctx.current?.close(); ctx.current = null }, [])

  async function toggle(name: RangeName) {
    stop()
    if (playing === name) return
    setFailed(false)
    try {
      const context = ctx.current ??= new AudioContext()
      const source = context.createBufferSource()
      source.buffer = audio
      source.connect(context.destination)
      active.current = source
      setPlaying(name)
      await context.resume()
      if (source !== active.current) return
      const from = name === 'ending' ? split / 1000 : name === 'lead' ? split / 1000 - 3 : 0
      const to = name === 'preview' || name === 'lead' ? split / 1000 : audio.duration
      const start = context.currentTime
      source.start(start, from, to - from)
      source.onended = stop
      const tick = () => {
        const position = Math.min(to, context.currentTime - start + from)
        if (cursor.current) cursor.current.style.left = position / audio.duration * 100 + '%'
        frame.current = requestAnimationFrame(tick)
      }
      tick()
    } catch {
      stop()
      setFailed(true)
    }
  }

  function playButton(name: RangeName) {
    const activeRange = playing === name
    const Icon = activeRange ? Square : Play
    return (
      <button type="button" className={`studio-${name}`} aria-pressed={activeRange} onClick={() => toggle(name)}>
        <Icon fill="currentColor" size={14} /> {activeRange ? t('Stop', 'रोकें') : labels[name]}
      </button>
    )
  }

  return (
    <div className="studio-player">
      <div className="studio-playhead">
        {playButton('full')}
        <span>{t('Pause at', 'यहाँ रुकें')} <b>{seconds(split)}</b> / {seconds(duration)}</span>
      </div>
      <label className="studio-wave">
        <span className="sr-only">{t('Where the game pauses', 'कहानी कहाँ रुकेगी')}</span>
        <svg viewBox="0 0 520 80" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="wave-hues">
              <stop offset={percent} stopColor="var(--mint)"/>
              <stop offset={percent} stopColor="var(--gold)"/>
            </linearGradient>
          </defs>
          <path d={wave} fill="none" stroke="url(#wave-hues)" strokeLinecap="round" strokeWidth="2.4"/>
        </svg>
        {playing && <span ref={cursor} aria-hidden="true" className="studio-cursor"/>}
        <span className="studio-handle" aria-hidden="true" style={{ left: percent }}><GripVertical size={16}/></span>
        <input type="range" min={100} max={duration - 100} step={1} value={split} onChange={e => onCut(+e.target.value)}
          aria-valuetext={seconds(split)} />
      </label>
      <div className="studio-playback">{playButton('preview')}{playButton('ending')}</div>
      {split > 8000 && playButton('lead')}
      {failed && <p className="error" role="alert">{t('Playback failed. Try again.', 'आवाज़ नहीं चली। फिर से कोशिश करें।')}</p>}
      {!!suggestion && <button type="button" className="ghost studio-suggest" onClick={() => onCut(suggestion)}>
        <Lightbulb size={16}/> {t('Suggested pause', 'सुझाया गया विराम')} · {seconds(suggestion)}
      </button>}
    </div>
  )
}
