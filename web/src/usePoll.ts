import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiFailure, call, type State } from './api'

/** One outstanding poll at a time. An action during a poll requests a fresh read. */
export function usePoll(roomId: string, token: string, onAuthLost: () => void) {
  const [state, setState] = useState<State | null>(null)
  const [offline, setOffline] = useState(false)
  const offset = useRef(0)
  const busy = useRef(false)
  const queued = useRef(false)
  const now = useCallback(() => Date.now() + offset.current, [])
  const refresh = useCallback(async function read() {
    if (busy.current) { queued.current=true; return }
    busy.current=true
    const t0=Date.now()
    try {
      const s=await call<State>('GET', '/rooms/'+roomId+'/state', token)
      offset.current=s.serverNow-(t0+Date.now())/2
      setState(s);setOffline(false)
    } catch (e) {
      if (e instanceof ApiFailure && (e.status===401 || e.status===404)) onAuthLost()
      else setOffline(true)
    } finally {
      busy.current=false
      if (queued.current){queued.current=false; await read()}
    }
  },[roomId,token,onAuthLost])
  useEffect(()=>{
    function poll(){ if(!busy.current && !document.hidden) void refresh() }
    function restore(){if(!document.hidden) void refresh()}
    poll()
    const timer=window.setInterval(poll,1000)
    document.addEventListener('visibilitychange',restore)
    return ()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',restore)}
  },[refresh])
  return {state, offline, now, refresh}
}
