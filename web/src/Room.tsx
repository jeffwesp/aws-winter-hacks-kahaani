import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, Copy, Link2, Mic, Play, Trash2, UsersRound } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { ApiFailure, call, type StoryRef } from './api'
import { usePoll } from './usePoll'
import { AudioRound } from './AudioRound'
import { Reveal } from './Reveal'
import { Modal } from './Modal'
import { useLanguage } from './language'
import { Reactions } from './Avatar'
import * as sound from './sound'
import './room.css'

const Recorder=lazy(()=>import('./Recorder').then(m=>({default:m.Recorder})))
const Editor=lazy(()=>import('./Editor').then(m=>({default:m.Editor})))
const RecapView=lazy(()=>import('./RecapView').then(m=>({default:m.RecapView})))

function Invite({link,close}:{link:string;close:()=>void}){
  const {t}=useLanguage()
  const [message,setMessage]=useState('')
  const input=useRef<HTMLInputElement>(null)
  async function copy(){
    try{await navigator.clipboard.writeText(link);setMessage(t('Copied','कॉपी हुआ'))}
    catch{input.current?.select();setMessage(t('Select and copy the link above.','ऊपर दिया लिंक चुनकर कॉपी करें।'))}
  }
  return <Modal title={t('Invite someone','किसी को बुलाएँ')} onClose={close}>
    <p className="muted">{t('Scan to take a seat, or share this private link with your players.','जुड़ने के लिए स्कैन करें या खिलाड़ियों के साथ निजी लिंक साझा करें।')}</p>
    <QRCodeSVG className="qr" value={link} marginSize={4} size={190} title={t('Invitation QR code','आमंत्रण क्यूआर कोड')}/>
    <input aria-label={t('Invite link','आमंत्रण लिंक')} ref={input} value={link} onFocus={e=>e.target.select()} readOnly/>
    <button className="primary wide copy" onClick={copy}>{message?<Check/>:<Copy/>}{message||t('Copy link','लिंक कॉपी करें')}</button>
  </Modal>
}

type Props={roomId:string;token:string;invite?:string;onLeave:()=>void;setScene:(scene:string)=>void}

export function Room({roomId,token,invite,onLeave,setScene}:Props) {
  const {state:s,offline,now,refresh}=usePoll(roomId,token,onLeave)
  const {t}=useLanguage()
  const [mode,setMode]=useState<{kind:'record'}|{kind:'edit';id:string}|null>(null)
  const [err,setErr]=useState('')
  const [busy,setBusy]=useState(false)
  const [sharing,setSharing]=useState(false)
  const [remove,setRemove]=useState<StoryRef|null>(null)
  const members=useRef(0)
  const scene=mode?'studio':s?.phase==='PLAYING'?'listen':s?.phase==='REVEAL'?'reveal':s?.phase==='RECAP'?'wrapped':
    !s||s.phase==='LOBBY'?'lobby':'question'
  useLayoutEffect(()=>{
    setScene(scene)
    window.scrollTo(0,0)
    sound.hush(!!mode)
    return ()=>sound.hush(false)
  },[scene,setScene,mode])
  useEffect(()=>{
    if(!s)return
    if(members.current && members.current<s.members.length)sound.chime()
    members.current=s.members.length
  },[s])
  if(!s)return <main className="loading" role="status">{offline?t('Reconnecting…','फिर जुड़ रहे हैं…'):t('Joining the gathering…','महफ़िल में जुड़ रहे हैं…')}</main>
  const host=s.me.role==='host', link=invite?location.origin+location.pathname+'#/join/'+roomId+'/'+invite:''
  const stories=s.stories??[]
  const record=()=>setMode({kind:'record'})
  const edit=(id:string)=>setMode({kind:'edit',id})
  const close=()=>{setMode(null);void refresh()}

  async function act(path:string,body?:unknown,method='POST'){
    if(busy)return
    setErr('');setBusy(true)
    try{await call(method,'/rooms/'+roomId+path,token,body); await refresh()}
    catch(e){setErr(e instanceof ApiFailure?e.message:t('Something went wrong. Try again.','कुछ गड़बड़ हुई। फिर कोशिश करें।'))}
    finally{setBusy(false)}
  }

  const library=host && stories.length>0 && <div className="library">
    {stories.map(story=><div className="story-row" key={story.id}>
      <span>{story.title || t('New recording','नई रिकॉर्डिंग')}</span>
      {story.status!=='UPLOADING' && <button className="ghost" onClick={()=>edit(story.id)}>{story.status==='READY'?t('Edit','संपादित करें'):t('Review','देखें')}</button>}
      <button className="ghost icon" aria-label={t('Withdraw story','कहानी हटाएँ')} onClick={()=>setRemove(story)}><Trash2 size={18}/></button>
      {story.status==='READY' && s.phase!=='RECAP' && <button className="primary" disabled={busy||s.members.length<2}
        onClick={()=>void act('/rounds',{storyId:story.id,expectedRevision:s.revision})}><Play size={16}/>
        {s.phase==='LOBBY'?t('Start round','दौर शुरू करें'):t('Play again','फिर खेलें')}</button>}
    </div>)}
  </div>

  function body(){
    if(mode?.kind==='record')return <Recorder roomId={roomId} token={token} onDone={edit} onClose={close}/>
    if(mode?.kind==='edit')return <Editor roomId={roomId} token={token} storyId={mode.id} onClose={close}/>
    if(!s)return null
    if(s.phase==='LOBBY')return <section className="lobby">
      <div className="welcome">
        <p className="eyebrow"><UsersRound size={17}/> {s.members.length} {t('around the fire','अलाव के पास')}</p>
        <h2>{t('The fire is warm.','अलाव जल रहा है।')}</h2>
        <p>{host?(s.members.length<2?t('Waiting for everyone to gather.','सबके आने का इंतज़ार है।'):t('Ready when you are, storyteller.','कहानीकार, जब चाहें शुरू करें।')):t('Waiting for the story to begin.','कहानी शुरू होने का इंतज़ार है।')}</p>
      </div>
      <Reactions s={s} token={token} refresh={refresh}/>
      {host && <div className="lobby-actions">
        <div className="actions">
          {link && <button onClick={()=>setSharing(true)}><Link2/>{t('Invite someone','किसी को बुलाएँ')}</button>}
          <button className="primary" onClick={record}><Mic size={20}/>{t('Tell a story','कहानी सुनाएँ')}</button>
        </div>
        {library}
      </div>}
      {!host && !sound.soundEnabled() && <SoundButton/>}
    </section>
    if(s.phase==='RECAP')return s.recap && <RecapView recap={s.recap} members={s.members} resume={host && s.reactions?()=>void act('/resume'):undefined}>{library}</RecapView>
    if(s.phase==='REVEAL')return <Reveal key={s.roundId} s={s}
      reactions={<Reactions s={s} token={token} refresh={refresh} mini/>}>
      {host?<><div className="row">
        <button className="primary" disabled={busy} onClick={()=>void act('/recap')}>{t('Finish and see recap','सारांश देखें')}</button>
        <button onClick={record}><Mic size={18}/>{t('Record another story','और कहानी रिकॉर्ड करें')}</button>
      </div>{library}</>:<p className="muted">{t('Waiting for the storyteller…','कहानीकार का इंतज़ार है…')}</p>}
    </Reveal>
    return <AudioRound key={s.roundId} s={s} now={now} token={token} refresh={refresh}>
      {host && s.phase==='CLOSING' && <button className="primary" disabled={busy} onClick={()=>void act('/rounds/'+s.roundId+'/reveal')}>{t('Reveal the ending','अंत सुनाएँ')}</button>}
    </AudioRound>
  }
  return <main className="gathering">
    {!mode && <div className={offline?'connection offline':'connection'} role="status">
      {offline?t('Reconnecting…','फिर जुड़ रहे हैं…'):t('Connected','जुड़ गए')} · {s.me.nickname}
    </div>}
    <Suspense fallback={<p className="loading">{t('Loading…','लोड हो रहा है…')}</p>}>{body()}</Suspense>
    {err && <p role="alert" className="error">{err}</p>}
    {sharing && <Invite link={link} close={()=>setSharing(false)}/>}
    {remove && <Modal title={t('Withdraw this story?','यह कहानी हटाएँ?')} onClose={()=>setRemove(null)}>
      <p className="muted">{t('This permanently removes the recording and its rounds from this gathering.','रिकॉर्डिंग और इसके दौर इस महफ़िल से हमेशा के लिए हट जाएँगे।')}</p>
      <div className="row copy"><button onClick={()=>setRemove(null)}>{t('Cancel','रद्द करें')}</button>
        <button className="primary" onClick={()=>{void act('/stories/'+remove.id,undefined,'DELETE');setRemove(null)}}>{t('Withdraw','हटाएँ')}</button></div>
    </Modal>}
  </main>
}

function SoundButton(){
  const {t}=useLanguage()
  const [enabled,setEnabled]=useState(false)
  return enabled?null:<button onClick={()=>void sound.enableSound().then(()=>setEnabled(true))}>{t('Enable sound','आवाज़ चालू करें')}</button>
}
