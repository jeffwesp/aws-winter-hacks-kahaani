import { useEffect, useState, type FormEvent } from 'react'
import { Check, ChevronLeft, Mic, RotateCcw } from 'lucide-react'
import { ApiFailure, call, type Story } from './api'
import { useLanguage } from './language'
import { StudioWave } from './StudioWave'
import { RATE } from './wav'
import './Studio.css'

const IDS = ['A', 'B', 'C', 'D']
const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()

type EditorProps = { roomId: string; token: string; storyId: string; onClose: () => void }

export function Editor({ roomId, token, storyId, onClose }: EditorProps) {
  const { t } = useLanguage()
  const [story, setStory] = useState<Story>()
  const [audio, setAudio] = useState<AudioBuffer>()
  const [skip, setSkip] = useState(false)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const path = `/rooms/${roomId}/stories/${storyId}`

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let timer = 0
    async function load() {
      try {
        const s = await call<Story>('GET', path, token)
        if (signal.aborted) return
        setStory(s)
        if (s.status === 'PROCESSING' && !skip) {
          timer = window.setTimeout(load, 2000)
          return
        }
        if (!s.sourceUrl) throw new Error('No source')
        const response = await fetch(s.sourceUrl, { signal })
        if (!response.ok) throw new Error('Source unavailable')
        const context = new OfflineAudioContext(1, 1, RATE)
        const decoded = await context.decodeAudioData(await response.arrayBuffer())
        if (!signal.aborted) setAudio(decoded)
      } catch {
        if (!signal.aborted) setFailed(true)
      }
    }
    timer = window.setTimeout(load, 0)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [path, token, skip, retry])

  if (story && audio) return <StoryForm story={story} audio={audio} path={path} token={token} onClose={onClose}/>
  return (
    <section className="studio studio-loading">
      <button className="ghost studio-back" onClick={onClose} aria-label={t('Back to gathering', 'महफ़िल में लौटें')}><ChevronLeft/></button>
      <Mic size={32} />
      <h2>{failed ? t('We couldn’t open the story.', 'कहानी नहीं खुली।') : t('Listening to your story…', 'आपकी कहानी सुन रहे हैं…')}</h2>
      {failed ? (
        <button onClick={() => { setFailed(false); setRetry(n => n + 1) }}><RotateCcw size={18}/>{t('Try again', 'फिर कोशिश करें')}</button>
      ) : (
        <>
          <p className="muted" role="status">{t('You’ll get to check the pause and the question before anyone can listen.',
            'बाकी लोगों को सुनाने से पहले आप विराम और सवाल जाँच सकेंगे।')}</p>
          {story?.canSkipAi && !skip && <button onClick={() => setSkip(true)}>{t('Write the question myself', 'सवाल ख़ुद लिखें')}</button>}
        </>
      )}
    </section>
  )
}

function StoryForm({ story, audio, path, token, onClose }: {
  story: Story; audio: AudioBuffer; path: string; token: string; onClose: () => void
}) {
  const { t } = useLanguage()
  const { draft, approved, durationMs } = story
  const base = approved ?? draft
  const words = story.words ?? []
  const [title, setTitle] = useState(approved?.title ?? story.title ?? draft?.title ?? '')
  const [question, setQuestion] = useState(base?.question ?? '')
  const [choices, setChoices] = useState<Record<string, string>>(base?.choices ?? { A: '', B: '', C: '', D: '' })
  const [correctId, setCorrectId] = useState(base?.correctId ?? '')
  const [split, setSplit] = useState(approved?.splitMs ?? draft?.cutMs ?? Math.round(durationMs / 2))
  const [customCaption, setCustomCaption] = useState<string | undefined>(approved?.caption)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const preview = words.filter(w => w[2] <= split).map(w => w[0]).join(' ')
  const automaticCaption = preview.length <= 300 ? preview : preview.slice(0, 299).replace(/\s+\S*$/, '') + '…'
  const caption = customCaption ?? automaticCaption
  const answer = normalize(choices[correctId] ?? '')
  const firstHidden = words.findIndex(w => w[2] > split)
  const hidden = words.slice(firstHidden).map(w => w[0]).join(' ')
  const matches = answer && (normalize(hidden) + ' ').startsWith(answer + ' ')
  const evidence = matches ? answer.split(' ').length : 1
  const mentions = (text: string) => !!answer && (' ' + normalize(text) + ' ').includes(' ' + answer + ' ')
  const spoiler = [title, question, caption].some(mentions)
  const audible = mentions(preview)
  const interrupted = firstHidden >= 0 && words[firstHidden][1] < split

  function cutBefore(i: number) {
    const start = words[i][1]
    const previous = words[i - 1]?.[2] ?? 0
    const point = Math.round((Math.min(previous, start) + start) / 2)
    setSplit(Math.max(100, Math.min(durationMs - 100, point)))
  }

  async function approve(event: FormEvent) {
    event.preventDefault()
    if (saving || spoiler) return
    setSaving(true)
    setErr('')
    try {
      await call('POST', path + '/approve', token, {
        version: story.version, splitMs: split, title, question, choices, correctId, caption,
      })
      onClose()
    } catch (e) {
      setSaving(false)
      setErr(e instanceof ApiFailure ? e.message : t('Couldn’t save. Try again.', 'कहानी नहीं सहेजी गई। फिर कोशिश करें।'))
    }
  }

  return (
    <section className="studio studio-edit" aria-labelledby="ed-h">
      <button className="ghost studio-back" disabled={saving} onClick={onClose} aria-label={t('Back to gathering', 'महफ़िल में लौटें')}><ChevronLeft/></button>
      <p className="eyebrow">{t('Your story', 'आपकी कहानी')} · 2 / 2</p>
      <h2 id="ed-h">{t('Find the perfect pause.', 'सही जगह पर रुकें।')}</h2>
      <div className="studio-columns">
        <div>
          <h3>{t('Keep the surprise for later', 'राज़ अभी मत खोलिए')}</h3>
          <p className="muted">{words.length
            ? t('Drag the marker or tap the first word of the ending.', 'निशान खिसकाएँ या अंत के पहले शब्द को छुएँ।')
            : t('Drag the marker. Listen to both parts to check the pause.', 'निशान खिसकाएँ। दोनों हिस्से सुनकर विराम की जाँच करें।')}</p>
          <StudioWave audio={audio} split={split} duration={durationMs} onCut={setSplit}/>
          {interrupted && <p className="muted" role="status">
            {t('The pause cuts through a word. Try a quiet spot nearby.',
              'विराम एक शब्द के बीच में है। थोड़ा आगे या पीछे की जगह चुनें।')}
          </p>}
          {words.length > 0 && (
            <div className="studio-words" role="group" aria-label={t('Transcript', 'कहानी के शब्द')} lang={story.language}>
              {words.map(([word, start, end], i) => (
                <button key={i} className={end <= split ? 'before' : i < firstHidden + evidence ? 'evidence' : ''}
                  disabled={start < 100 || start > durationMs - 100} aria-pressed={i === firstHidden}
                  onClick={() => cutBefore(i)}>{word}</button>
              ))}
            </div>
          )}
          <label className="studio-caption">
            {t('Preview caption', 'पहले हिस्से के शब्द')} <span className="muted">{t('· optional', '· वैकल्पिक')}</span>
            <textarea aria-label={t('Preview caption', 'पहले हिस्से के शब्द')} value={caption} onChange={e => setCustomCaption(e.target.value)}
              rows={2} maxLength={300} placeholder={t('Only what they’ll hear before the pause', 'जो विराम से पहले सुनाई दे, बस वही लिखें')}/>
          </label>
          {words.length > 0 && customCaption !== undefined && caption !== automaticCaption && (
            <button className="ghost studio-reset" onClick={() => setCustomCaption(undefined)}><RotateCcw size={15}/>
              {t('Use transcript up to the pause', 'विराम से पहले के शब्द भरें')}</button>
          )}
        </div>
        <form onSubmit={approve}>
          <h3>{t('What should everyone guess?', 'सब क्या अनुमान लगाएँ?')}</h3>
          <p className="muted">{approved ? t('Review your approved story.', 'अपनी मंज़ूर की गई कहानी जाँचें।')
            : draft ? t('AI draft · Check every detail before sharing.', 'एआई का सुझाव · पहले हर बात जाँचें।')
            : t('Written by hand · Keep the answer a secret.', 'ख़ुद लिखें · जवाब अभी राज़ रहने दें।')}</p>
          <label>{t('Story title', 'कहानी का नाम')}
            <input value={title} onChange={e => setTitle(e.target.value)} maxLength={60} required placeholder={t('Give your memory a name', 'अपनी याद को एक नाम दें')}/>
          </label>
          <label>{t('Question', 'सवाल')}
            <input value={question} onChange={e => setQuestion(e.target.value)} minLength={5} maxLength={200} required placeholder={t('What happened next?', 'फिर क्या हुआ?')}/>
          </label>
          <fieldset>
            <legend>{t('Four choices', 'चार विकल्प')} <span className="muted">{t('· mark the correct one', '· सही जवाब चुनें')}</span></legend>
            {IDS.map(id => (
              <div key={id} className={`studio-choice ${correctId === id ? 'selected' : ''}`}>
                <span>{id}</span>
                <input value={choices[id] ?? ''} onChange={e => setChoices({ ...choices, [id]: e.target.value })}
                  maxLength={80} aria-label={t('Choice ', 'विकल्प ') + id} placeholder={t('Answer', 'जवाब')} required/>
                <label>
                  <input type="radio" name="correct" checked={correctId === id} onChange={() => setCorrectId(id)}
                    aria-label={t('Correct answer is ', 'सही जवाब है ') + id} required/>
                  <Check aria-hidden="true" size={18} />
                </label>
              </div>
            ))}
          </fieldset>
          {spoiler && <p className="error" role="alert">{t('Remove the answer from the title, caption or question.', 'शीर्षक, पहले हिस्से या सवाल में जवाब न दें।')}</p>}
          {audible && !spoiler && <p className="error" role="alert">{t('Check the preview. The answer may already be audible.', 'पहला हिस्सा जाँचें। जवाब पहले ही सुनाई दे सकता है।')}</p>}
          {err && <p role="alert" className="error">{err}</p>}
          <button className="primary" disabled={saving || spoiler}>
            <Check size={19}/>{saving ? t('Saving…', 'सहेज रहे हैं…') : t('Approve for the room', 'महफ़िल के लिए मंज़ूर करें')}
          </button>
        </form>
      </div>
    </section>
  )
}
