import type { Recap } from './api'

function card(r: Recap): string {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1350
  const g = c.getContext('2d')!
  g.fillStyle = '#0b2132'; g.fillRect(0, 0, 1080, 1350)
  g.fillStyle = '#ffd89b'; g.beginPath(); g.arc(880, 220, 90, 0, 7); g.fill()
  g.fillStyle = '#0b2132'; g.beginPath(); g.arc(920, 190, 80, 0, 7); g.fill()
  g.fillStyle = '#fff'; g.font = '700 120px Georgia, serif'; g.fillText('Kahaani', 80, 260)
  g.fillStyle = '#ffb36b'; g.font = 'italic 44px Georgia, serif'; g.fillText('The game ends. The stories stay.', 80, 330)
  g.fillStyle = '#8be0cb'; g.font = '700 34px sans-serif'; g.fillText(r.stories.length > 1 ? 'STORIES' : 'STORY', 80, 470)
  g.fillStyle = '#fff'; g.font = '56px Georgia, serif'
  r.stories.slice(0, 3).forEach((t, i) => g.fillText(t.slice(0, 34), 80, 540 + i * 72))
  g.fillStyle = '#8be0cb'; g.font = '700 34px sans-serif'; g.fillText(`${r.guesses} GUESS${r.guesses === 1 ? '' : 'ES'}  ·  SCORES`, 80, 800)
  g.fillStyle = '#fff'; g.font = '48px sans-serif'
  r.scores.slice(0, 6).forEach((s, i) => g.fillText(`${i + 1}. ${s.nickname.slice(0, 18)}   ${s.points}`, 80, 870 + i * 70))
  g.fillStyle = '#ffb36b'; g.font = 'italic 36px Georgia, serif'
  g.fillText('This winter, give your family a reason to tell their stories.', 80, 1290, 920)
  return c.toDataURL('image/png')
}

export function RecapView({ recap }: { recap: Recap }) {
  const download = () => { const a = document.createElement('a'); a.href = card(recap); a.download = 'kahaani-recap.png'; a.click() }
  return (
    <section className="stage" aria-labelledby="recap-h">
      <h2 id="recap-h">Tonight’s stories</h2>
      <p>{recap.stories.join(' · ') || 'No stories'}</p>
      <p className="muted">{recap.guesses} guess{recap.guesses === 1 ? '' : 'es'} made</p>
      <ol className="scores">{recap.scores.map(s => <li key={s.id}><span>{s.nickname}</span><strong>{s.points}</strong></li>)}</ol>
      <button className="primary" onClick={download}>Download recap card</button>
      <p className="muted">The card has titles and scores only. The private audio stays in the room.</p>
    </section>
  )
}
