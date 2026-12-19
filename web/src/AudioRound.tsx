import { useEffect, useRef, useState } from 'react'
import { ApiFailure, call, type State } from './api'
import * as sound from './sound'
import { useLanguage } from './language'
import { LiveWave } from './LiveWave'

export function useTick(ms = 200) {
  const [, set] = useState(0)
  useEffect(() => { const t = window.setInterval(() => set(x => x + 1), ms); return () => window.clearInterval(t) }, [ms])
}

/** Preview playback (scheduled from the server clock), then the vote. The ending is never available here. */
export function AudioRound({ s, now, token, refresh, children }: { s: State; now: () => number; token: string; refresh: () => Promise<void>; children?: React.ReactNode }) {
  useTick()
  const { t: tr } = useLanguage()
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

  const total = voting ? s.closeAt! - s.voteAt! : 1
  const frac = voting ? Math.max(0, Math.min(1, (s.closeAt! - t) / total)) : 0
  const R = 44, C = 2 * Math.PI * R
  const narrator = s.members.find(m => m.role === 'host')?.nickname
  const waiting = s.phase === 'PLAYING' && t < s.playAt!
  return (
    <section className={`stage round ${voting || s.phase === 'CLOSING' ? 'asking' : 'listening'}`} aria-labelledby="round-h">
      <p className="eyebrow">{s.title}</p>
      {s.caption ? <h2 id="round-h" className="quote">“{s.caption}”</h2> : <h2 id="round-h" className="visually-hidden">{tr('Listen to the story', 'कहानी सुनें')}</h2>}
      {s.phase === 'PLAYING' && (
        <>
          {narrator && <p className="muted">{waiting ? tr('Get ready. ', 'तैयार हो जाइए। ') : ''}{tr(`${narrator} is telling a story`, `${narrator} कहानी सुना रहे हैं`)}</p>}
          {!enabled && <button className="primary big" onClick={() => void sound.enableSound().then(() => setEnabled(true))}>🔊 {tr('Enable sound', 'आवाज़ चालू करें')}</button>}
          {enabled && blocked && <button className="primary big" onClick={() => void sound.play((now() - s.playAt!) / 1000).then(ok => setBlocked(!ok))}>▶ {tr('Play', 'चलाएँ')}</button>}
          <p role="timer" aria-label={`Listen. Voting opens in ${left} seconds`} className="count">{waiting ? tr('Get ready…', 'तैयार हो जाइए…') : tr(`Listen… voting opens in ${left}s`, `सुनिए… ${left} सेकंड में वोटिंग`)}</p>
          <LiveWave />
        </>)}
      {(voting || s.phase === 'CLOSING') && (
        <>
          <h3 className="question pause">{s.question}</h3>
          <div className="timer-ring" role="timer" aria-label={voting ? `${left} seconds left` : 'Voting closed'}>
            <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r={R} className="track" />
              <circle cx="50" cy="50" r={R} className="arc" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} /></svg>
            <span className="count">{voting ? left : '–'}</span>
          </div>
          <p className="muted">{voting ? tr('Time left to answer', 'जवाब देने का समय') : tr('Voting closed', 'वोटिंग बंद')}
            {s.answeredCount !== undefined && ` · ${s.answeredCount} ${tr('answered', 'ने जवाब दिया')}`}</p>
          {s.isNarrator ? <p className="muted">{tr('You are the storyteller. Everyone else is guessing your ending.', 'आप कहानीकार हैं। बाकी सब आपका अंत अंदाज़ा रहे हैं।')}</p> : (
            <div className="choices" role="group" aria-label="Choices">
              {Object.entries(s.choices ?? {}).map(([id, text]) => (
                <button key={id} className={`choice-btn c-${id} ${s.myChoice === id ? 'mine' : ''}`} disabled={!voting || s.hasVoted || sending}
                  aria-pressed={s.myChoice === id} onClick={() => void vote(id)}>
                  <span className="letter">{id}</span><span className="text">{text}</span>{s.myChoice === id && <span className="tick"> ✓ {tr('locked in', 'पक्का')}</span>}
                </button>))}
            </div>)}
          {s.hasVoted && <p role="status" className="locked-note">{tr('Your answer is locked in. Waiting for everyone…', 'आपका जवाब पक्का हो गया। सबका इंतज़ार है…')}</p>}
        </>)}
      {err && <p role="alert" className="error">{err}</p>}
      {children}
    </section>
  )
}
