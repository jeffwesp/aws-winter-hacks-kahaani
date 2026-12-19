import {useState} from 'react'
import {Flame, UsersRound, LockKeyhole, Mic, MessagesSquare, Heart, ArrowRight} from 'lucide-react'
import {ApiFailure, call, saveSession} from './api'
import {Modal} from './Modal'
import {useLanguage} from './language'
import {enableSound} from './sound'

export function Home({joinRoom,invite,notice}:{joinRoom?:string;invite?:string;notice?:string}){
  const {t}=useLanguage()
  const [which,setWhich]=useState<'create'|'join'|null>(joinRoom?'join':null)
  const [nick,setNick]=useState('')
  const [link,setLink]=useState('')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const join=which==='join'
  const startText=t('Start a gathering','महफ़िल शुरू करें'), joinText=t('Join a gathering','महफ़िल में जुड़ें')

  async function submit(e:React.FormEvent){
    e.preventDefault()
    setBusy(true);setError('')
    void enableSound()
    try{
      const match=(joinRoom?'#/join/'+joinRoom+'/'+invite:link.trim()).match(/#\/join\/([0-9a-f]{12})\/([\w-]{22})$/)
      if(join && !match){
        setError(t('Paste the full invitation link from your storyteller.','कहानीकार का पूरा आमंत्रण लिंक डालें।'));return
      }
      const result=await call<{roomId:string;session:string;invite?:string}>('POST',join?'/rooms/'+match![1]+'/join':'/rooms',undefined,
        {nickname:nick.trim(),invite:join?match![2]:undefined})
      saveSession(result.roomId,result.session,result.invite)
      location.replace('#/room/'+result.roomId)
    }catch(e){setError(e instanceof ApiFailure ? e.message : t('Could not connect. Please try again.','कनेक्शन नहीं मिला। फिर कोशिश करें।'))}
    finally{setBusy(false)}
  }
  function close(){setWhich(null);setError('');if(joinRoom) location.replace('#/')}
  return <main className="landing">
    <section className="invitation">
      <div className="kicker"><span/>{t('A winter storytelling game','सर्दियों की कहानियों का खेल')}</div>
      <h1>{t('The game ends.','खेल ख़त्म होता है।')}<br/><em>{t('The stories stay.','कहानियाँ रह जाती हैं।')}</em></h1>
      <p>{t('Gather around the fire. Share a winter memory.','अलाव के पास आएँ। सर्दियों की कोई याद सुनाएँ।')}<br/>{t('See who remembers what happened next.','देखें, किसे याद है कि फिर क्या हुआ।')}</p>
      <div className="actions">
        <button className="primary" onClick={()=>setWhich('create')}><Flame/>{startText}</button>
        <button onClick={()=>setWhich('join')}><UsersRound/>{joinText}</button>
      </div>
      {notice && <p role="status">{notice}</p>}
    </section>
    <ol className="steps">
      <li><Mic/>{t('Tell a story','कहानी सुनाएँ')}</li>
      <li><MessagesSquare/>{t('Guess the ending','अंत बताएँ')}</li>
      <li><Heart/>{t('Relive the memory','याद फिर से जिएँ')}</li>
    </ol>
    {which && <Modal title={join?joinText:startText} onClose={close}>
      <form onSubmit={submit}>
        <p className="muted">{join?t('Take a seat by the fire.','अलाव के पास बैठिए।'):t('You’ll be tonight’s storyteller.','आज के कहानीकार आप हैं।')}</p>
        {join && !joinRoom && <label>{t('Private invitation link','निजी आमंत्रण लिंक')}<input placeholder={t('Paste your link here','लिंक यहाँ डालें')} value={link} autoComplete="off" onChange={e=>setLink(e.target.value)} required/></label>}
        <label>{t('Your nickname','आपका नाम')}<input placeholder={t('What should we call you?','आपको क्या बुलाएँ?')} maxLength={24} required autoComplete="nickname" value={nick} onChange={e=>setNick(e.target.value)}/></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary wide" disabled={!nick.trim()||busy}>{busy?t('Just a moment…','एक पल…'):join?t('Join gathering','जुड़ें'):t('Create room','कमरा बनाएँ')}<ArrowRight/></button>
        <p className="fine"><LockKeyhole size={15}/>{t('Invite only · Rooms expire after 24 hours','केवल आमंत्रण से · 24 घंटे के लिए')}</p>
      </form>
    </Modal>}
  </main>
}
