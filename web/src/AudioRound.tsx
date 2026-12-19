import { useEffect, useRef, useState } from 'react'
import { ApiFailure, call, type State } from './api'
import * as sound from './sound'

export function useTick(ms = 200) {
  const [, set] = useState(0)
  useEffect(() => { const t = window.setInterval(() => set(x => x + 1), ms); return () => window.clearInterval(t) }, [ms])
}

/** Preview playback (scheduled from the server clock), then the vote. The ending is never available here. */
export function AudioRound({ s, now, token, refresh }: { s: State; now: () => number; token: string; refresh: () => Promise<void> }) {
  useTick()
  const [enabled, setEnabled] = useState(sound.soundEnabled())
  const [blocked, setBlocked] = useState(false)
  const [err, setErr] = useState('')
  const [sending, setSending] = useState(false)
  const url = useRef<{ round: string; url: string } | null>(null)
  if (s.previewUrl && url.current?.round !== s.roundId) url.current = { round: s.roundId!, url: s.previewUrl } // keep the first signed URL
  const started = useRef<string>('')

  useEffect(() => {
    if (!enabled || !url.current || started.current === s.roundId) return
    sound.load(url.current.url)
    const wait = Math.max(0, s.playAt! - now())
    const late = now() - s.playAt!
    if (late > (s.voteAt! - s.playAt!)) return // joined after the preview ended
    const t = window.setTimeout(async () => {
      started.current = s.roundId!
      const off = Math.max(0, (now() - s.playAt!) / 1000)
      if (!(await sound.play(off))) setBlocked(true)
    }, wait)
    return () => window.clearTimeout(t)
  }, [enabled, s.roundId, s.playAt, s.voteAt, now, s.previewUrl])

  const t = now()
  const voting = s.phase === 'VOTING'
  const left = Math.max(0, Math.ceil(((voting ? s.closeAt! : s.phase === 'PLAYING' ? s.voteAt! : 0) - t) / 1000))

  async function vote(optionId: string) {
    setSending(true); setErr('')
    try { await call('POST', `/rooms/${s.roomId}/rounds/${s.roundId}/votes`, token, { optionId }); await refresh() }
    catch (e) { setErr(e instanceof ApiFailure ? e.message : 'Could not send your answer') }
    finally { setSending(false) }
  }

  return (
    <section className="stage" aria-labelledby="round-h">
      <p className="eyebrow">{s.title}</p>
      {s.caption ? <h2 id="round-h" className="quote">“{s.caption}”</h2> : <h2 id="round-h" className="visually-hidden">Listen to the story</h2>}
      {s.phase === 'PLAYING' && (
        <>
          {!enabled && <button className="primary big" onClick={() => void sound.enableSound().then(() => setEnabled(true))}>🔊 Enable sound</button>}
          {enabled && blocked && <button className="primary big" onClick={() => void sound.play((now() - s.playAt!) / 1000).then(ok => setBlocked(!ok))}>▶ Play</button>}
          <p role="timer" aria-label={`Listen. Voting opens in ${left} seconds`} className="count">{t < s.playAt! ? 'Get ready…' : `Listen… voting opens in ${left}s`}</p>
          <div className="wave" aria-hidden="true" />
        </>)}
      {(voting || s.phase === 'CLOSING') && (
        <>
          <h3 className="question">{s.question}</h3>
          <p role="timer" aria-label={`${left} seconds left`} className="count">{voting ? `${left} s left` : 'Voting closed'}</p>
          {s.isNarrator ? <p className="muted">You are the storyteller. Everyone else is guessing your ending.</p> : (
            <div className="choices" role="group" aria-label="Choices">
              {Object.entries(s.choices ?? {}).map(([id, text]) => (
                <button key={id} className={`choice-btn ${s.myChoice === id ? 'mine' : ''}`} disabled={!voting || s.hasVoted || sending}
                  aria-pressed={s.myChoice === id} onClick={() => void vote(id)}>
                  <span className="letter">{id}</span>{text}{s.myChoice === id && <span className="tick"> ✓ locked in</span>}
                </button>))}
            </div>)}
          {s.hasVoted && <p role="status">Your answer is locked in. Waiting for everyone…</p>}
        </>)}
      {err && <p role="alert" className="error">{err}</p>}
    </section>
  )
}
