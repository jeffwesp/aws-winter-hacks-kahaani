import {memo, useEffect, useState} from 'react'
import {type State, type Reaction, call} from './api'
import {useLanguage} from './language'

const wool = [
  ['#c33d2d','#ff9664','#742535'],['#04796f','#76dbc7','#143f4b'],
  ['#ce7226','#ffcf67','#822e23'],['#395993','#91c3ff','#1b3158'],
  ['#a13a63','#ffadd1','#6d2541'],['#508050','#b1dc8b','#304038']
]
const skin=['#f8c097','#b76941','#ea9d64','#955035','#d7834b']
const hair=['#261b21','#543022','#443337','#b6abad']

export const Avatar=memo(function Avatar({id}:{id:string}){
  const seed=parseInt(id.slice(1),16) || 0
  const [coat,trim,shade]=wool[seed%wool.length]
  const face=skin[(seed>>5&7)%skin.length], curls=hair[seed>>10&3]
  const glasses=seed>>15&1, long=seed>>19&1, muffs=seed>>20&1
  const [,scarf]=wool[(seed%6+2+(seed>>23&1))%6]
  return <svg className="portrait" viewBox="0 0 100 104" aria-hidden="true" style={{animationDelay:-(seed%42)/10+'s'}}>
    <path fill={shade} d="M7 88Q9 61 50 61T93 88Q50 119 7 88"/>
    <path fill={coat} d="M13 91Q15 66 50 69T88 91Q50 114 13 91"/>
    <path fill={curls} d={long?'M17 45Q14 14 49 13T83 43L88 78Q71 91 51 79Q27 92 12 78Z':'M17 45Q14 13 50 14T83 45L80 67H20Z'}/>
    <path fill={scarf} d="M28 67Q47 76 73 66L75 81Q57 93 26 83ZM60 79L74 78L78 96L62 101Z"/>
    <path d="M29 75Q55 84 72 74M64 88L76 85M65 94L77 91" stroke={shade} opacity=".5" strokeWidth="3" fill="none"/>
    <g fill={face}><circle cx="21" cy="55" r="7"/><circle cx="79" cy="55" r="7"/><rect x="21" y="24" width="58" height="53" rx="25"/></g>
    <path fill={curls} d="M18 55Q8 14 49 14Q88 15 82 54Q74 49 65 35Q50 47 32 43L39 38Q28 39 18 55"/>
    <g fill="#ed6747" opacity=".52"><ellipse cx="31" cy="61" rx="6" ry="3"/><ellipse cx="69" cy="61" rx="6" ry="3"/></g>
    <g className="blink" fill="#271924" style={{animationDelay:-(seed%63)/10+'s'}}><circle cx="37" cy="54" r="2.9"/><circle cx="63" cy="54" r="2.9"/></g>
    <path d="M44 65Q50 71 56 65" stroke="#592321" strokeWidth="2.6" strokeLinecap="round" fill="none"/>
    {!!glasses && <g fill="none" stroke="#33202b" strokeWidth="2"><circle cx="36" cy="54" r="10"/><circle cx="64" cy="54" r="10"/><path d="M46 54Q50 51 54 54"/></g>}
    {muffs?<g><path fill="none" stroke={trim} strokeWidth="5" d="M17 51Q12 14 50 14T83 51"/>
      {[17,83].map(x=><ellipse key={x} cx={x} cy="53" rx="9" ry="14" fill={coat} stroke={trim} strokeWidth="3"/>)}</g>
      :<g><circle cx="50" cy="11" r="10" fill={trim}/>
        <path fill={coat} d="M17 33Q21 13 50 13T83 33Z"/>
        <path d="M27 30L35 23 43 29 51 22 59 29 67 23 74 30" stroke={trim} strokeWidth="3" fill="none"/>
        <rect x="13" y="30" width="74" height="11" rx="5" fill={trim}/>
        <path d="M18 34H82" stroke={shade} strokeDasharray="2 4" opacity=".45" strokeWidth="5"/>
      </g>}
  </svg>
})

export function Seats({s,events,mini=false}:{s:State;events:Reaction[];mini?:boolean}){
  const {t}=useLanguage()
  return <div className={`seats ${mini?'mini':''} ${s.members.length>6?'crowded':''}`}>
    {[0,1].map(side=><div className="side" key={side}>
      {s.members.filter((_,i)=>i%2===side).map(m=><div key={m.id} data-id={m.id} className={`seat ${m.role==='host'?'narrator':''}`}>
        <Avatar id={m.id}/>
        <strong title={m.nickname}>{m.nickname}</strong>
        {m.role==='host' && !mini && <small>{t('Storyteller','कहानीकार')}</small>}
        {events.filter(e=>e.memberId===m.id).map(e=><span className="reaction" key={e.id}>{e.emoji}</span>)}
      </div>)}
    </div>)}
  </div>
}

// Seed the time boundary from the first authorized response so refreshes skip old events.
export function Reactions({s,token,refresh,mini=false}:{s:State; token:string; refresh:()=>Promise<void>;mini?:boolean}){
  const [joined]=useState(s.serverNow)
  const [until,setUntil]=useState(0)
  const [error,setError]=useState(false)
  const {t}=useLanguage()
  const [disabled,setDisabled]=useState(false)
  useEffect(()=>{
    if(!until)return
    const timer=setTimeout(()=>setDisabled(false),Math.max(0,until-Date.now()))
    return ()=>clearTimeout(timer)
  },[until])
  async function react(emoji:string){
    setDisabled(true);setError(false)
    try{
      await call('POST','/rooms/'+s.roomId+'/reactions',token,{id:crypto.randomUUID(),emoji,roundId:s.roundId})
      await refresh()
    }catch{setError(true)}
    finally{setUntil(Date.now()+1010)}
  }
  const events=s.reactions?.filter(e=>e.at>joined)??[]
  return <div className={mini?'celebrate':'circle'}>
    <Seats s={s} events={events} mini={mini}/>
    {s.reactions && <div className="reaction-bar">
      {['❤️','😂','🥹','😮','👏','🔥'].map(emoji=><button key={emoji} className="icon ghost" disabled={disabled}
        aria-label={t('React with ','प्रतिक्रिया ')+emoji} onClick={()=>void react(emoji)}>{emoji}</button>)}
    </div>}
    {error && <p role="alert" className="fine">{t('Try your reaction again in a moment.','कुछ देर बाद फिर कोशिश करें।')}</p>}
  </div>
}
