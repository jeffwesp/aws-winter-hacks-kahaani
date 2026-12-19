import { useState } from 'react'
import { CircleHelp, ChevronDown, Globe2, Volume2, VolumeX, Mic, MessagesSquare, Heart, Settings2 } from 'lucide-react'
import { Modal } from './Modal'
import { useLanguage } from './language'
import * as sound from './sound'

export function Header({reduced,toggleEffects,inRoom}:{reduced:boolean;toggleEffects:()=>void;inRoom:boolean}){
  const {t,hi,toggle}=useLanguage()
  const [ambient,setAmbient]=useState(false)
  const [modal,setModal]=useState<'help'|'settings'|null>(null)
  const help=t('How to play','कैसे खेलें')
  const soundLabel=ambient?t('Mute fireplace and chimes','आग और घंटियों की आवाज़ बंद करें'):t('Turn on fireplace and chimes','आग और घंटियों की आवाज़ चालू करें')
  return <header className="site-header">
    <a className="wordmark" href="#/" aria-label="Kahaani"><img alt="" src="/favicon.svg"/>Kahaani</a>
    <nav>
      <button className="ghost help" aria-label={help} onClick={()=>setModal('help')}><CircleHelp/><span>{help}</span></button>
      <span className="divider"/>
      <button className="ghost icon" aria-label={soundLabel} title={soundLabel} aria-pressed={ambient}
        onClick={()=>{sound.ambience(!ambient);setAmbient(!ambient)}}>{ambient?<Volume2/>:<VolumeX/>}</button>
      <button className="ghost locale" aria-label={t('Language and effects','भाषा और प्रभाव')} onClick={()=>setModal('settings')}>
        <Globe2/>{hi?'हि':'EN'}<ChevronDown size={15}/>
      </button>
    </nav>
    {modal==='help' && <Modal title={help} onClose={()=>setModal(null)}>
      <div className="guide">
        <Mic/><div><h3>{t('Tell a story','कहानी सुनाएँ')}</h3>{t('Start a gathering, share the private link and record a memory. Choose a pause just before the surprise.','महफ़िल शुरू करें, निजी लिंक भेजें और याद रिकॉर्ड करें। राज़ खुलने से ठीक पहले विराम चुनें।')}</div>
        <MessagesSquare/><div><h3>{t('Guess the ending','अंत का अनुमान लगाएँ')}</h3>{t('Listen together. When the story stops, everyone except the storyteller has 15 seconds to guess.','साथ सुनें। कहानी रुकने पर कहानीकार के अलावा सभी के पास अनुमान लगाने के लिए 15 सेकंड हैं।')}</div>
        <Heart/><div><h3>{t('Relive the memory','याद फिर से जिएँ')}</h3>{t('Hear the real ending. Each correct guess earns 100 points. Take home a keepsake with your scores.','असली अंत सुनें। हर सही जवाब के लिए 100 अंक मिलते हैं। याद के लिए अपने अंकों की तस्वीर रखें।')}</div>
      </div>
      <button className="primary" onClick={()=>setModal(null)}>{t('Got it','समझ गया')}</button>
    </Modal>}
    {modal==='settings' && <Modal title={t('Preferences','पसंद')} onClose={()=>setModal(null)}>
      <label>{t('Interface language','इंटरफ़ेस की भाषा')}
        <select value={hi?'hi':'en'} onChange={toggle}><option value="en">English</option><option value="hi">हिन्दी</option></select></label>
      <button className="wide" aria-pressed={reduced} onClick={toggleEffects}><Settings2/>{reduced?t('Use full effects','सभी प्रभाव चालू करें'):t('Reduce motion and effects','गति और प्रभाव कम करें')}</button>
      <p className="fine">{t('Stories stay in their original language. The speaker button controls only fireplace sounds and chimes.','कहानियाँ मूल भाषा में ही रहेंगी। स्पीकर से सिर्फ़ आग और घंटियों की आवाज़ बदलती है।')}</p>
      {inRoom && <p className="fine">{t('Your seat is saved in this tab.','इस टैब में आपकी जगह सुरक्षित है।')}</p>}
    </Modal>}
  </header>
}
