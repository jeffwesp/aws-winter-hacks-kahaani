import { useEffect, useRef, useState } from 'react'
import type { State } from './api'
import * as sound from './sound'

export function Reveal({ s, children }: { s: State; children?: React.ReactNode }) {
  const [blocked, setBlocked] = useState(false)
  const [playing, setPlaying] = useState(false)
  const url = useRef<string>('')
  if (s.endingUrl && !url.current) url.current = s.endingUrl
  useEffect(() => {
    if (!url.current) return
    sound.load(url.current)
    sound.onEnded(() => setPlaying(false))
    void sound.play(0).then(ok => { setBlocked(!ok); setPlaying(ok) })
    return () => { sound.onEnded(() => undefined); sound.stop() }
  }, [s.roundId])
  return (
    <section className="stage" aria-labelledby="rev-h">
      <p className="eyebrow">{s.title}</p>
      <h2 id="rev-h" className="question">{s.question}</h2>
      <p className="answer" role="status">✓ The answer: <strong>{s.correctId}. {s.answerText}</strong></p>
      <div className="row">
        {(blocked || !playing) && <button className="primary" onClick={() => void sound.play(0).then(ok => { setBlocked(!ok); setPlaying(ok) })}>▶ {blocked ? 'Play the ending' : 'Hear the ending again'}</button>}
        {playing && <span className="muted">Playing the storyteller’s ending…</span>}
      </div>
      <table className="results"><caption>Who guessed what</caption>
        <thead><tr><th>Player</th><th>Guess</th><th>Points</th></tr></thead>
        <tbody>{s.results?.map(r => (
          <tr key={r.id}><td>{r.nickname}</td>
            <td>{r.choice ? `${r.choice}${r.choice === s.correctId ? ' ✓ correct' : ' ✗'}` : 'no answer'}</td><td>{r.points}</td></tr>))}</tbody>
      </table>
      {children}
    </section>
  )
}
