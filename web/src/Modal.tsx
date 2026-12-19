import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { useLanguage } from './language'

export function Modal({children,onClose,title}:{children:ReactNode;onClose:()=>void;title:string}){
  const dialog=useRef<HTMLDialogElement>(null)
  const {t}=useLanguage()
  useEffect(()=>{
    const el=dialog.current!
    el.showModal()
    el.querySelector<HTMLInputElement>('input:not([readonly])')?.focus()
    return ()=>el.close()
  },[])
  return <dialog ref={dialog} onCancel={onClose} aria-label={title}
    onClick={e=>{if(e.target===dialog.current)onClose()}}>
    <div className="dialog-content">
      <button className="icon ghost dismiss" aria-label={t('Close','बंद करें')} onClick={onClose}><X/></button>
      <h2>{title}</h2>
      {children}
    </div>
  </dialog>
}
