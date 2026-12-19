import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ChevronLeft, LockKeyhole, Mic, RefreshCw, RotateCcw, Square, Upload } from 'lucide-react'
import { ApiFailure, call } from './api'
import { useLanguage } from './language'
import { toWav16k } from './wav'
import './Studio.css'

const MIN_S = 3, MAX_S = 45
const prompts = [
  ['What’s your funniest winter trip story?', 'सर्दियों की किसी यात्रा का सबसे मज़ेदार किस्सा सुनाइए।'],
  ['What happened during your first snowfall?', 'पहली बार बर्फ़ गिरी तो क्या हुआ?'],
  ['Share a Christmas memory nobody knows.', 'क्रिसमस की कोई अनसुनी याद सुनाइए।'],
  ['What was your biggest New Year’s surprise?', 'नए साल पर सबसे बड़ा सरप्राइज़ क्या था?'],
  ['Which winter memory still makes your family laugh?', 'सर्दियों की कौन सी बात याद करके घर में आज भी हँसी आती है?'],
]

/** One real measurement per bar. The centre stays clear around the stop control. */
function LiveWave({ analyser }: { analyser: AnalyserNode }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const g = canvas.current!.getContext('2d')!
    const samples = new Float32Array(analyser.fftSize)
    let frame = 0
    function paint() {
      analyser.getFloatTimeDomainData(samples)
      g.clearRect(0, 0, 800, 160)
      g.lineWidth = 5
      g.lineCap = 'round'
      g.strokeStyle = '#ffd595'
      g.beginPath()
      for (let x = 5; x < 800; x += 10) {
        if (x > 256 && x < 544) continue
        const start = Math.floor((x - 5) * samples.length / 800)
        let amp = 0
        for (let i = start; i < start + samples.length / 80; i++) amp = Math.max(amp, Math.abs(samples[i]))
        const height = Math.min(77, Math.sqrt(amp) * 100)
        g.moveTo(x, 80 - height)
        g.lineTo(x, 80 + height)
      }
      g.stroke()
      frame = requestAnimationFrame(paint)
    }
    paint()
    return () => cancelAnimationFrame(frame)
  }, [analyser])
  return <canvas className="studio-live" ref={canvas} width="800" height="160" aria-hidden="true" />
}

function Sprig() {
  return (
    <svg aria-hidden="true" viewBox="0 0 112 60" width="112" height="60" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <path d="M11 43Q50 47 95 18M25 43L11 33M35 42L18 27M48 39L30 21M43 40L32 50M55 37L43 52M63 34L55 49M70 31L65 44M80 26L78 36" />
      <path d="M64 33Q59 16 46 12Q44 24 64 33ZM73 29Q77 8 89 6Q90 17 73 29ZM48 39Q21 56 17 52Q21 46 48 39Z" fill="currentColor" stroke="none" />
      <g fill="#f3a765" stroke="none"><circle cx="60" cy="10" r="3"/><circle cx="68" cy="13" r="4"/><circle cx="62" cy="19" r="3.5"/></g>
    </svg>
  )
}

type Clip = { wav: Blob; seconds: number; url: string }
type ActiveRecording = { recorder: MediaRecorder; context: AudioContext; timer: number }

export function Recorder({ roomId, token, onDone, onClose }: {
  roomId: string; token: string; onDone: (id: string) => void; onClose: () => void
}) {
  const { t, hi } = useLanguage()
  const [lang, setLang] = useState(hi ? 'hi-IN' : 'en-IN')
  const [prompt, setPrompt] = useState(0)
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null)
  const [secs, setSecs] = useState(0)
  const [clip, setClip] = useState<Clip | null>(null)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const active = useRef<ActiveRecording | null>(null)
  const alive = useRef(false)

  function release() {
    const recording = active.current
    if (!recording) return
    active.current = null
    const { recorder, context, timer } = recording
    window.clearInterval(timer)
    recorder.onstop = recorder.onerror = recorder.ondataavailable = null
    if (recorder.state !== 'inactive') recorder.stop()
    recorder.stream.getTracks().forEach(track => track.stop())
    void context.close()
  }

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false; release() }
  }, [])
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url) }, [clip])

  async function accept(blob: Blob, fromMic = false) {
    setBusy(t('Preparing audio…', 'आवाज़ तैयार हो रही है…'))
    setErr('')
    try {
      // Some recorders append a final packet beyond the stop time. Only trim mic captures.
      const audio = await toWav16k(blob, fromMic ? MAX_S : undefined)
      if (!alive.current) return
      if (audio.seconds < MIN_S) setErr(t('Tell us a little more. Record at least 3 seconds.', 'थोड़ा और सुनाइए। कम से कम 3 सेकंड रिकॉर्ड करें।'))
      else if (audio.seconds > MAX_S) setErr(t('Choose a shorter recording, up to 45 seconds.', '45 सेकंड तक की छोटी रिकॉर्डिंग चुनें।'))
      else setClip({ ...audio, url: URL.createObjectURL(audio.wav) })
    } catch {
      setErr(t('We couldn’t read this audio. Try a WAV or MP3 file.', 'यह फ़ाइल नहीं खुली। WAV या MP3 फ़ाइल चुनें।'))
    } finally { setBusy('') }
  }

  async function start() {
    setErr('')
    setBusy(t('Allow microphone access to begin.', 'शुरू करने के लिए माइक्रोफ़ोन की अनुमति दें।'))
    let stream: MediaStream | undefined
    let context: AudioContext | undefined
    const unavailable = t('Microphone unavailable. Check your permissions or upload a recording.', 'माइक्रोफ़ोन नहीं मिला। अनुमति जाँचें या रिकॉर्डिंग अपलोड करें।')
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!alive.current) { stream.getTracks().forEach(track => track.stop()); return }
      const recorder = new MediaRecorder(stream)
      context = new AudioContext()
      const meter = context.createAnalyser()
      meter.fftSize = 2048
      context.createMediaStreamSource(stream).connect(meter)
      const chunks: Blob[] = []
      recorder.ondataavailable = e => chunks.push(e.data)
      recorder.onerror = () => { discard(); setErr(unavailable) }
      recorder.onstop = () => {
        release()
        setAnalyser(null)
        setSecs(0)
        void accept(new Blob(chunks, { type: recorder.mimeType }), true)
      }
      recorder.start()
      setAnalyser(meter)
      setSecs(0)
      const began = performance.now()
      const timer = window.setInterval(() => {
        const elapsed = (performance.now() - began) / 1000
        setSecs(Math.min(elapsed, MAX_S))
        if (elapsed >= MAX_S && recorder.state === 'recording') recorder.stop()
      }, 100)
      active.current = { recorder, context, timer }
    } catch {
      stream?.getTracks().forEach(track => track.stop())
      void context?.close()
      setErr(unavailable)
    } finally { setBusy('') }
  }

  function stop() {
    const recorder = active.current?.recorder
    if (recorder?.state === 'recording') recorder.stop()
  }

  function discard() {
    release()
    setSecs(0)
    setErr('')
    setAnalyser(null)
    setClip(null)
  }

  async function upload() {
    if (!clip) return
    setBusy(t('Saving your story…', 'कहानी सहेज रहे हैं…'))
    setErr('')
    try {
      const made = await call<{ storyId: string; upload: { url: string; headers: Record<string, string> } }>(
        'POST', `/rooms/${roomId}/stories`, token, { language: lang, size: clip.wav.size })
      const put = await fetch(made.upload.url, { method: 'PUT', headers: made.upload.headers, body: clip.wav })
      if (!put.ok) throw new Error()
      await call('POST', `/rooms/${roomId}/stories/${made.storyId}/finish`, token)
      if (alive.current) onDone(made.storyId)
    } catch (e) {
      setErr(e instanceof ApiFailure ? e.message : t('Upload failed. Please try again.', 'अपलोड नहीं हुआ। फिर से कोशिश करें।'))
    } finally { setBusy('') }
  }

  const recordLabel = analyser ? t('Stop recording', 'रिकॉर्डिंग रोकें') : t('Start recording', 'रिकॉर्ड करें')
  return (
    <section className="studio studio-record" aria-labelledby="rec-h">
      <button className="ghost studio-back" onClick={onClose} aria-label={t('Back to gathering', 'महफ़िल में लौटें')} disabled={!!busy && !!clip}><ChevronLeft /></button>
      <p className="eyebrow">{t('Your story', 'आपकी कहानी')} · 1 / 2</p>
      <h2 id="rec-h">{clip ? t('Listen again.', 'फिर से सुनें।') : t('Tell a winter story.', 'सर्दियों की कहानी सुनाएँ।')}</h2>
      {!clip && <>
        <div className="studio-prompt">
          <p aria-live="polite">{prompts[prompt][hi ? 1 : 0]}</p>
          {!analyser && <button className="ghost" onClick={() => setPrompt((prompt + 1) % prompts.length)}
            title={t('Try another prompt', 'नया सुझाव देखें')} aria-label={t('Try another prompt', 'नया सुझाव देखें')}><RefreshCw size={17}/></button>}
        </div>
        <p className="muted studio-tip">{t('Or tell your own. Leave a beat before the surprise, then finish the story.', 'या अपना किस्सा सुनाएँ। राज़ खोलने से पहले ज़रा रुकें, फिर कहानी पूरी करें।')}</p>
        <div className="studio-mic-wrap">
          {analyser ? <LiveWave analyser={analyser}/> : <><Sprig/><Sprig/></>}
          <button id="studio-mic" className={`studio-mic ${analyser ? 'is-live' : ''}`} onClick={analyser ? stop : start} aria-label={recordLabel} disabled={!!busy}>
            <svg className="studio-progress" aria-hidden="true" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="48" fill="none" stroke="#ffdf9a66" strokeWidth="1" />
              <circle cx="50" cy="50" r="48" fill="none" stroke="#ffe5b3" strokeWidth="3" pathLength="45" strokeDasharray={`${secs} 45`}/>
            </svg>
            {analyser ? <Square size={29} fill="currentColor"/> : <Mic size={37} strokeWidth={1.9}/>}
          </button>
        </div>
        <label htmlFor="studio-mic" className="studio-duration">
          {recordLabel} <span>{analyser ? `0:${String(Math.floor(secs)).padStart(2, '0')} / 0:45` : t('3–45 sec', '3–45 सेकंड')}</span>
        </label>
      </>}
      {clip && <audio controls src={clip.url} aria-label={t('Your recording', 'आपकी रिकॉर्डिंग')}/>}
      {!analyser && <label className="studio-language">
        {t('Spoken language', 'कहानी की भाषा')}
        <select value={lang} onChange={e => setLang(e.target.value)} disabled={!!busy}>
          <option value="en-IN">English (India)</option>
          <option value="hi-IN">हिन्दी · Hindi</option>
        </select>
      </label>}
      {clip ? (
        <div className="row studio-actions">
          <button className="ghost" disabled={!!busy} onClick={discard}><RotateCcw size={17}/>{t('Record again', 'फिर रिकॉर्ड करें')}</button>
          <button className="primary" disabled={!!busy} onClick={upload}>{t('Use this recording', 'इसे इस्तेमाल करें')} <ArrowRight size={18}/></button>
        </div>
      ) : analyser ? (
        <button className="ghost" onClick={discard}>{t('Discard', 'हटाएँ')}</button>
      ) : (
        <>
          <input hidden ref={file} type="file" accept="audio/*" disabled={!!busy} onChange={e => {
            const audio = e.target.files?.[0]
            if (audio) void accept(audio)
            e.target.value = ''
          }} />
          <button className="studio-upload" disabled={!!busy} onClick={() => file.current?.click()}><Upload size={17}/>{t('Upload a recording', 'रिकॉर्डिंग अपलोड करें')}</button>
        </>
      )}
      {busy && <p role="status">{busy}</p>}
      {err && <p role="alert" className="error">{err}</p>}
      <p className="studio-consent"><LockKeyhole size={16} aria-hidden="true"/>
        {t('Only upload with permission. You agree to private cloud processing and playback in this gathering. Room access ends after 24 hours.',
          'अनुमति लेकर ही अपलोड करें। आप निजी क्लाउड प्रोसेसिंग और इस महफ़िल में कहानी सुनाने से सहमत हैं। महफ़िल 24 घंटे में बंद हो जाती है।')}</p>
    </section>
  )
}
