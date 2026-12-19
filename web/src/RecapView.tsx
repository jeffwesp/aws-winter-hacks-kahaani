import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import type { Member, Recap } from './api'
import { useLanguage, type Translate } from './language'

const mins = (ms: number) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
const list = (xs: string[]) => xs.join(' & ')

type Award = { name: string; who: string }
/** Only awards supported by recorded numbers. */
function awards(r: Recap, t: Translate): Award[] {
  const out: Award[] = []
  if (r.historians?.length) out.push({ name: t('Family Historian', 'परिवार के इतिहासकार'), who: list(r.historians) })
  if ((r.rounds?.length ?? 0) > 1 && r.surprises?.length) out.push({ name: t('Most Surprising Story', 'सबसे चौंकाने वाली कहानी'), who: list(r.surprises) })
  if (r.loved?.length) out.push({ name: t('Most Loved Memory', 'सबसे प्यारी याद'), who: list(r.loved) })
  return out
}

async function card(r: Recap, members: number, t: Translate): Promise<string> {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1350
  const g = c.getContext('2d')!
  await Promise.all(['700 64px "Lora Variable"', 'italic 400 40px "Lora Variable"', '600 34px "DM Sans Variable"', '500 40px "Noto Sans Devanagari Variable"']
    .map(f => document.fonts.load(f, 'Kahaani कहानी').catch(() => [])))
  const serif = '"Lora Variable","Noto Sans Devanagari Variable",Georgia,serif', sans = '"DM Sans Variable","Noto Sans Devanagari Variable",sans-serif'
  g.fillStyle = '#071521'; g.fillRect(0, 0, 1080, 1350)
  try {
    const img = new Image(); img.src = '/winter.webp'; await img.decode()
    const k = Math.max(1080 / img.width, 1350 / img.height)
    g.drawImage(img, -(img.width * k - 1080) * .72, (1350 - img.height * k) / 2, img.width * k, img.height * k)
  } catch { /* the plain night sky still makes a good card */ }
  const shade = g.createLinearGradient(0, 0, 0, 1350)
  shade.addColorStop(0, '#071521ee'); shade.addColorStop(.45, '#071521b0'); shade.addColorStop(.72, '#07152140'); shade.addColorStop(1, '#071521b8')
  g.fillStyle = shade; g.fillRect(0, 0, 1080, 1350)
  g.textBaseline = 'alphabetic'
  g.fillStyle = '#fff4de'; g.font = `600 118px ${serif}`; g.fillText('Kahaani', 80, 210)
  g.fillStyle = '#ffae57'; g.font = `italic 400 40px ${serif}`; g.fillText(t('The game ends. The stories stay.', 'खेल ख़त्म होता है। कहानियाँ रह जाती हैं।'), 80, 280)
  g.fillStyle = '#9cdac7'; g.font = `700 30px ${sans}`
  const stats = [`${members} ${t('gathered', 'साथ थे')}`, `${r.stories.length} ${t(r.stories.length === 1 ? 'story' : 'stories', 'कहानी')}`, `${r.guesses} ${t(r.guesses === 1 ? 'guess' : 'guesses', 'अंदाज़े')}`]
  if (r.durationMs) stats.push(mins(r.durationMs))
  g.fillText(stats.join('   ·   ').toUpperCase(), 80, 360, 920)
  g.fillStyle = '#fff4de'; g.font = `500 56px ${serif}`
  let y = 460
  r.stories.slice(0, 3).forEach(s => { g.fillText('“' + (s.length > 30 ? s.slice(0, 29) + '…' : s) + '”', 80, y, 920); y += 76 })
  y += 30
  g.font = `700 28px ${sans}`; g.fillStyle = '#ffd58a'
  awards(r, t).forEach(a => { g.beginPath(); g.arc(92, y - 10, 8, 0, 7); g.fill(); g.fillText(a.name.toUpperCase(), 116, y); g.fillStyle = '#fff4de'; g.font = `500 40px ${serif}`; g.fillText(a.who.slice(0, 34), 80, y + 50, 920); y += 112; g.font = `700 28px ${sans}`; g.fillStyle = '#ffd58a' })
  y = Math.max(y + 10, 800)
  g.fillStyle = '#9cdac7'; g.font = `700 28px ${sans}`; g.fillText(t('SCORES', 'अंक'), 80, y); y += 18
  g.fillStyle = '#fff4de'; g.font = `500 44px ${sans}`
  r.scores.slice(0, 5).forEach((s, i) => { y += 66; g.textAlign = 'left'; g.fillText(`${i + 1}.  ${s.nickname.slice(0, 20)}`, 80, y); g.textAlign = 'right'; g.fillText(String(s.points), 1000, y) })
  g.textAlign = 'left'
  g.fillStyle = '#ffd58a'; g.shadowColor = '#071521'; g.shadowBlur = 14; g.font = `italic 400 40px ${serif}`
  g.fillText(t('Come back by the fire again soon.', 'जल्दी फिर अलाव के पास आइएगा।'), 80, 1280, 920)
  return c.toDataURL('image/png')
}

export function RecapView({ recap, members, resume, children }: { recap: Recap; members: Member[]; resume?: () => void; children?: React.ReactNode }) {
  const { t } = useLanguage()
  const [i, setI] = useState(0)
  const [busy, setBusy] = useState(false)
  const won = awards(recap, t)
  const pages = useMemo(() => {
    const p = ['intro']
    if (recap.historians?.length) p.push('historian')
    if ((recap.rounds?.length ?? 0) > 1 && recap.surprises?.length) p.push('surprise')
    if (recap.loved?.length) p.push('loved')
    p.push('final')
    return p
  }, [recap])
  const page = pages[Math.min(i, pages.length - 1)]
  async function download() {
    setBusy(true)
    try { const a = document.createElement('a'); a.href = await card(recap, members.length, t); a.download = 'kahaani-wrapped.png'; a.click() }
    finally { setBusy(false) }
  }
  const top = recap.scores[0]?.points
  return (
    <section className="stage wrapped" aria-labelledby="recap-h" aria-live="polite">
      <p className="eyebrow">{i + 1} / {pages.length}</p>
      <div className="page" key={page}>
        {page === 'intro' && <>
          <h2 id="recap-h">{t('Tonight, you made memories.', 'आज रात आपने यादें बनाईं।')}</h2>
          <ul className="bigstats">
            <li><strong>{members.length}</strong>{t('around the fire', 'अलाव के पास')}</li>
            <li><strong>{recap.stories.length}</strong>{t(recap.stories.length === 1 ? 'story' : 'stories', 'कहानियाँ')}</li>
            <li><strong>{recap.guesses}</strong>{t(recap.guesses === 1 ? 'guess' : 'guesses', 'अंदाज़े')}</li>
            {recap.durationMs ? <li><strong>{mins(recap.durationMs)}</strong>{t('of stories', 'कहानियों के')}</li> : null}
          </ul></>}
        {page === 'historian' && <><h2 id="recap-h">{t('The Family Historian', 'परिवार के इतिहासकार')}</h2>
          <p className="hero">{list(recap.historians!)}</p>
          <p className="muted">{t(`remembered the most, with ${top} points`, `सबसे ज़्यादा याद रखा — ${top} अंक`)}</p></>}
        {page === 'surprise' && <><h2 id="recap-h">{t('The Biggest Surprise', 'सबसे बड़ा आश्चर्य')}</h2>
          <p className="hero">“{list(recap.surprises!)}”</p>
          <p className="muted">{t('Fewest people guessed this ending.', 'इस अंत का सबसे कम लोगों ने अंदाज़ा लगाया।')}</p></>}
        {page === 'loved' && <><h2 id="recap-h">{t('The Most Loved Memory', 'सबसे प्यारी याद')}</h2>
          <p className="hero">“{list(recap.loved!)}”</p>
          <p className="muted">{t('It drew the most reactions.', 'इस पर सबसे ज़्यादा प्रतिक्रियाएँ आईं।')}</p></>}
        {page === 'final' && <><h2 id="recap-h">{t('Your Winter Wrapped', 'आपका विंटर रैप्ड')}</h2>
          <p className="muted">{recap.stories.map(s => '“' + s + '”').join(' · ')}</p>
          {won.length > 0 && <ul className="awards">{won.map(a => <li key={a.name}><span>{a.name}</span><strong>{a.who}</strong></li>)}</ul>}
          <ol className="scores">{recap.scores.map(s => <li key={s.id}><span>{s.nickname}</span><strong>{s.points}</strong></li>)}</ol>
          <p className="fine">{t('The card has titles, names and scores only. The private audio stays in the room.', 'कार्ड में सिर्फ़ शीर्षक, नाम और अंक हैं। निजी ऑडियो कमरे में ही रहता है।')}</p>
          <div className="row">
            <button className="primary" disabled={busy} onClick={() => void download()}><Download size={18} />{t('Download our Wrapped', 'हमारा रैप्ड डाउनलोड करें')}</button>
            {resume && <button onClick={resume}>{t('Play another story', 'एक और कहानी खेलें')}</button>}
            <button onClick={() => { location.hash = '#/' }}>{t('Gather again', 'फिर इकट्ठा हों')}</button>
          </div>
          {resume && children}</>}
      </div>
      <div className="pager">
        <button className="ghost" disabled={i === 0} onClick={() => setI(i - 1)} aria-label={t('Previous page', 'पिछला पन्ना')}><ChevronLeft /></button>
        <span className="dots" aria-hidden="true">{pages.map((_, k) => <i key={k} className={k === i ? 'on' : ''} />)}</span>
        <button className="ghost" disabled={i >= pages.length - 1} onClick={() => setI(i + 1)} aria-label={t('Next page', 'अगला पन्ना')}><ChevronRight /></button>
      </div>
    </section>
  )
}
