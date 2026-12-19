import { useEffect, useRef, useState } from 'react'
import { call, type Story } from './api'
import { toWav16k } from './wav'

const MIN_S = 3, MAX_S = 45

export function Recorder({ roomId, token, onDone }: { roomId: string; token: string; onDone: (id: string) => void }) {
  const [lang, setLang] = useState<'en-IN' | 'hi-IN'>('en-IN')
  const [rec, setRec] = useState(false)
  const [secs, setSecs] = useState(0)
  const [clip, setClip] = useState<{ wav: Blob; seconds: number; url: string } | null>(null)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const mr = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const chunks = useRef<Blob[]>([])
  const timer = useRef<number>(0)

  const release = () => { stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; window.clearInterval(timer.current) }
  useEffect(() => release, [])

  async function accept(blob: Blob) {
    setBusy('Preparing audio…'); setErr('')
    try {
      const { wav, seconds } = await toWav16k(blob)
      if (seconds < MIN_S) throw new Error(`Please record at least ${MIN_S} seconds.`)
      if (seconds > MAX_S) throw new Error(`Recordings can be at most ${MAX_S} seconds (this one is ${Math.round(seconds)}).`)
      setClip({ wav, seconds, url: URL.createObjectURL(wav) })
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not read that audio.') } finally { setBusy('') }
  }

  async function start() {
    setErr('')
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true })
      stream.current = s
      chunks.current = []
      const r = new MediaRecorder(s)
      r.ondataavailable = e => chunks.current.push(e.data)
      r.onstop = () => { release(); void accept(new Blob(chunks.current, { type: r.mimeType })) }
      r.start(); mr.current = r; setRec(true); setSecs(0)
      const t0 = Date.now()
      timer.current = window.setInterval(() => {
        const s2 = Math.floor((Date.now() - t0) / 1000); setSecs(s2)
        if (s2 >= MAX_S) stop()
      }, 250)
    } catch { setErr('Microphone is not available. You can choose an audio file instead.') }
  }
  function stop() { if (mr.current?.state === 'recording') mr.current.stop(); setRec(false) }
  function discard() { if (rec) { mr.current!.onstop = null; mr.current!.stop(); release(); setRec(false) } if (clip) URL.revokeObjectURL(clip.url); setClip(null) }

  async function upload() {
    if (!clip) return
    setBusy('Uploading…'); setErr('')
    try {
      const made = await call<{ storyId: string; upload: { url: string; headers: Record<string, string> } }>(
        'POST', `/rooms/${roomId}/stories`, token, { language: lang, size: clip.wav.size })
      const put = await fetch(made.upload.url, { method: 'PUT', headers: made.upload.headers, body: clip.wav })
      if (!put.ok) throw new Error('Upload failed. Please try again.')
      await call<Story>('POST', `/rooms/${roomId}/stories/${made.storyId}/finish`, token)
      onDone(made.storyId)
    } catch (e) { setErr(e instanceof Error ? e.message : 'Upload failed.') } finally { setBusy('') }
  }

  return (
    <section className="card" aria-labelledby="rec-h">
      <h2 id="rec-h">Record your winter story</h2>
      <p className="muted">15–45 seconds. Say it up to the surprise, then keep going: the game will pause just before it.</p>
      <p className="consent">By continuing you agree to record this story, process it in the cloud, and play it to the people in this room.</p>
      <label>Language you will speak
        <select value={lang} onChange={e => setLang(e.target.value as 'en-IN' | 'hi-IN')}>
          <option value="en-IN">English (India)</option><option value="hi-IN">Hindi</option>
        </select>
      </label>
      {!clip && (
        <div className="row">
          {!rec ? <button className="primary" onClick={start} disabled={!!busy}>● Record</button>
                : <><button className="primary" onClick={stop}>■ Stop ({secs}s)</button><button onClick={discard}>Discard</button></>}
          <label className="file">or choose an audio file
            <input type="file" accept="audio/*" disabled={rec || !!busy} onChange={e => { const f = e.target.files?.[0]; if (f) void accept(f) }} />
          </label>
        </div>
      )}
      {clip && (
        <div>
          <audio controls src={clip.url} />
          <p className="muted">{clip.seconds.toFixed(1)} seconds</p>
          <div className="row"><button className="primary" onClick={upload} disabled={!!busy}>Use this recording</button><button onClick={discard} disabled={!!busy}>Discard</button></div>
        </div>
      )}
      {busy && <p role="status">{busy}</p>}
      {err && <p role="alert" className="error">{err}</p>}
    </section>
  )
}
