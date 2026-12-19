import { useEffect, useRef, useState } from 'react'
import { Check, Play, X } from 'lucide-react'
import type { State } from './api'
import * as sound from './sound'
import { useLanguage } from './language'
import { LiveWave } from './LiveWave'

export function Reveal({ s, reactions, children }: { s: State; reactions?: React.ReactNode; children?: React.ReactNode }) {
  const { t } = useLanguage()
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
  const rows = [...(s.results ?? [])].sort((a, b) => b.points - a.points)
  return (
    <section className="stage reveal" aria-labelledby="rev-h">
      <p className="eyebrow">{s.title}</p>
      <h2 id="rev-h" className="question">{s.question}</h2>
      <p className="answer" role="status">{t('The answer', 'जवाब')}: <strong>{s.correctId}. {s.answerText}</strong></p>
      <div className="ending">
        {playing && <><p className="muted">{t('Playing the storyteller’s ending…', 'कहानीकार का अंत चल रहा है…')}</p><LiveWave /></>}
        {(blocked || !playing) && <button className="primary" onClick={() => void sound.play(0).then(ok => { setBlocked(!ok); setPlaying(ok) })}>
          <Play size={16} /> {blocked ? t('Play the ending', 'अंत सुनें') : t('Hear the ending again', 'अंत फिर सुनें')}</button>}
      </div>
      {reactions}
      <table className="results"><caption>{t('Who guessed what', 'किसने क्या चुना')}</caption>
        <thead><tr><th>{t('Player', 'खिलाड़ी')}</th><th>{t('Guess', 'जवाब')}</th><th>{t('Points', 'अंक')}</th></tr></thead>
        <tbody>{rows.map(r => (
          <tr key={r.id} className={r.choice === s.correctId ? 'right' : ''}><td>{r.nickname}</td>
            <td>{r.choice ? <>{r.choice}{r.choice === s.correctId ? <Check size={16} aria-label={t('correct', 'सही')} /> : <X size={16} aria-label={t('wrong', 'ग़लत')} />}</> : t('no answer', 'जवाब नहीं')}</td><td>{r.points}</td></tr>))}</tbody>
      </table>
      {children}
    </section>
  )
}
