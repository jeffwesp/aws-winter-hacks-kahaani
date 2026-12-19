import { useEffect, useMemo, useRef, useState } from 'react'
import { ApiFailure, call, type Story } from './api'

const IDS = ['A', 'B', 'C', 'D']

export function Editor({ roomId, token, storyId, onClose }: { roomId: string; token: string; storyId: string; onClose: () => void }) {
  const [story, setStory] = useState<Story | null>(null)
  const [skipAi, setSkipAi] = useState(false)
  const [title, setTitle] = useState('')
  const [q, setQ] = useState('')
  const [choices, setChoices] = useState<Record<string, string>>({ A: '', B: '', C: '', D: '' })
  const [correct, setCorrect] = useState('')
  const [split, setSplit] = useState(0)
  const [caption, setCaption] = useState('')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [fromAi, setFromAi] = useState(false)
  const filled = useRef(false)
  const audio = useRef<HTMLAudioElement>(null)
  const stopAt = useRef<number | null>(null)

  useEffect(() => {
    let alive = true, t = 0
    const load = async () => {
      try {
        const s = await call<Story>('GET', `/rooms/${roomId}/stories/${storyId}`, token)
        if (!alive) return
        setStory(s)
        if (!filled.current && s.status !== 'PROCESSING') {
          filled.current = true
          const base = s.approved
          const d = s.draft
          setTitle(s.title ?? ''); setQ(base?.question ?? d?.question ?? ''); setChoices(base?.choices ?? d?.choices ?? { A: '', B: '', C: '', D: '' })
          setCorrect(base?.correctId ?? d?.correctId ?? '')
          setSplit(base?.splitMs ?? d?.cutMs ?? Math.round(s.durationMs / 2))
          setCaption(base?.caption ?? d?.caption ?? '')
          setFromAi(!base && !!d)
        }
        if (s.status === 'PROCESSING') t = window.setTimeout(load, 2000)
      } catch (e) { if (alive) setErr(e instanceof ApiFailure ? e.message : 'Could not load the story') }
    }
    void load()
    return () => { alive = false; window.clearTimeout(t) }
  }, [roomId, storyId, token])

  const words = story?.words
  const preCaption = useMemo(() => (words ? words.filter(w => w[2] <= split).map(w => w[0]).join(' ') : ''), [words, split])
  const processing = story?.status === 'PROCESSING' && !skipAi
  const a = audio.current

  function playRange(from: number, to: number | null) {
    if (!a) return
    stopAt.current = to; a.currentTime = from / 1000; void a.play()
  }
  function setCutBeforeWord(i: number) {
    if (!words || i < 1) return
    setSplit(Math.round((words[i - 1][2] + words[i][1]) / 2))
  }

  async function approve() {
    if (!story) return
    setErr(''); setMsg('Saving…')
    try {
      const r = await call<{ warnings: string[] }>('POST', `/rooms/${roomId}/stories/${storyId}/approve`, token, {
        version: story.version, splitMs: split, title, question: q, choices, correctId: correct, caption: caption || preCaption })
      setMsg(r.warnings.length ? r.warnings.join(' ') : 'Approved. This story is ready to play.')
      onClose()
    } catch (e) { setMsg(''); setErr(e instanceof ApiFailure ? e.message : 'Could not save') }
  }

  if (!story) return <section className="card"><p role="status">{err || 'Loading story…'}</p></section>
  if (processing)
    return (
      <section className="card"><h2>Listening to your story…</h2>
        <p role="status" className="muted">Transcribing and drafting a question. You can keep waiting, or write it yourself.</p>
        {story.canSkipAi && <button onClick={() => setSkipAi(true)}>Write the question myself</button>}
        <button onClick={onClose}>Back</button>
      </section>)

  return (
    <section className="card editor" aria-labelledby="ed-h">
      <h2 id="ed-h">Review the pause</h2>
      <p className="badge">{fromAi ? 'Draft written by AI: please check it' : 'Written by hand (manual editor)'}</p>
      {story.aiError && <p className="muted">AI draft unavailable ({story.aiError.replace(/_/g, ' ')}), so this one is manual.</p>}
      {story.sourceUrl && <audio ref={audio} src={story.sourceUrl} preload="auto" controls
        onTimeUpdate={e => { if (stopAt.current !== null && e.currentTarget.currentTime * 1000 >= stopAt.current) { e.currentTarget.pause(); stopAt.current = null } }} />}
      <label>Where the game pauses: {(split / 1000).toFixed(2)} s
        <input type="range" min={100} max={Math.max(200, story.durationMs - 100)} step={10} value={split} onChange={e => setSplit(+e.target.value)} />
      </label>
      <div className="row">
        <button onClick={() => playRange(Math.max(0, split - 2500), split)}>▶ Hear the end of the question half</button>
        <button onClick={() => playRange(split, null)}>▶ Hear the ending half</button>
      </div>
      {words && words.length > 0 && (
        <details open><summary>Transcript: tap the first word of the answer to cut just before it</summary>
          <p className="words">{words.map((w, i) => (
            <button key={i} className={`word ${w[2] <= split ? 'before' : ''}`} onClick={() => setCutBeforeWord(i)}>{w[0]}</button>))}</p>
        </details>)}
      <label>Story title<input value={title} maxLength={60} onChange={e => setTitle(e.target.value)} /></label>
      <label>Question<input value={q} maxLength={200} onChange={e => setQ(e.target.value)} /></label>
      <fieldset><legend>Four choices: mark the correct one</legend>
        {IDS.map(id => (
          <div className="choice" key={id}>
            <input type="radio" name="correct" id={`c-${id}`} checked={correct === id} onChange={() => setCorrect(id)} aria-label={`Correct answer is ${id}`} />
            <span className="letter">{id}</span>
            <input value={choices[id] ?? ''} maxLength={80} onChange={e => setChoices({ ...choices, [id]: e.target.value })} aria-label={`Choice ${id}`} />
            {correct === id && <span className="tick">✓ correct</span>}
          </div>))}
      </fieldset>
      <label>Caption shown while the preview plays (only the part players can hear)
        <input placeholder="Optional" value={caption || preCaption} maxLength={300} onChange={e => setCaption(e.target.value)} /></label>
      <div className="row">
        <button className="primary" onClick={approve} disabled={!correct}>Approve for the room</button>
        <button onClick={onClose}>Back</button>
      </div>
      {msg && <p role="status">{msg}</p>}
      {err && <p role="alert" className="error">{err}</p>}
    </section>
  )
}
