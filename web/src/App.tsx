import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Home } from './Home'
import { loadSession } from './api'
import { Language } from './language'
import { Header } from './Header'
import { WinterScene } from './WinterScene'

const Room = lazy(() => import('./Room').then(m=>({default:m.Room})))
const parse = () => location.hash.replace(/^#\/?/, '').split('/')

export default function App() {
  const [parts, setParts] = useState(parse)
  const [notice, setNotice] = useState('')
  const [hi,setHi]=useState(()=>localStorage.getItem('lang')==='hi')
  const [reduced,setReduced]=useState(()=>localStorage.getItem('effects')==='low')
  const t=(en:string,hindi:string)=>hi?hindi:en
  const [scene,setScene]=useState('lobby')
  useEffect(()=>{
    function update(){ setParts(parse()); window.scrollTo(0,0) }
    addEventListener('hashchange',update)
    return ()=> removeEventListener('hashchange',update)
  },[])
  useEffect(()=>{
    document.documentElement.lang=hi?'hi':'en'
    document.documentElement.classList.toggle('reduced',reduced)
    localStorage.setItem('lang',hi?'hi':'en')
    localStorage.setItem('effects',reduced?'low':'full')
  },[hi,reduced])
  const [route,id,invite] = parts
  const sess=(route==='room'||route==='join') && id ? loadSession(id) : null
  const leave = useCallback(() => {
    sessionStorage.removeItem('kahaani:'+id)
    setNotice(hi?'सत्र समाप्त हो गया। फिर से जुड़ने के लिए आमंत्रण लिंक खोलें।':'This session has ended. Open a fresh invite to join again.')
    location.hash = '#/'
  }, [hi,id])
  useEffect(()=>{
    if(route==='join' && sess) location.replace('#/room/'+id)
  },[route,id,sess])
  const joining = route==='join' && !!id && !!invite
  return <Language.Provider value={{hi,t,toggle:()=>setHi(v=>!v)}}>
    <div className={sess?'room':'home'} data-scene={sess?scene:'home'}>
      <WinterScene reduced={reduced}/>
      <Header reduced={reduced} toggleEffects={()=>setReduced(v=>!v)} inRoom={!!sess}/>
      {sess?<Suspense fallback={<p className="loading">{t('Gathering…','जुड़ रहे हैं…')}</p>}>
        <Room key={id} roomId={id} token={sess.token} invite={sess.invite} onLeave={leave} setScene={setScene}/>
      </Suspense>:<Home key={route} joinRoom={joining?id:undefined} invite={invite}
        notice={route==='room'?t('Use your private invitation link to join.','निजी आमंत्रण लिंक से जुड़ें।'):notice}/>}
    </div>
  </Language.Provider>
}
