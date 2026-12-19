import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiFailure, call, type State } from './api'

/** Polls /state once a second with one request in flight. Keeps a server-clock offset (request midpoint). */
export function usePoll(roomId: string, token: string, onAuthLost: () => void) {
  const [state, setState] = useState<State | null>(null)
  const [offline, setOffline] = useState(false)
  const offset = useRef(0)
  const busy = useRef(false)
  const timer = useRef(0)
  const now = useCallback(() => Date.now() + offset.current, [])

  const refresh = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    const t0 = Date.now()
    try {
      const s = await call<State>('GET', `/rooms/${roomId}/state`, token)
      const t1 = Date.now()
      offset.current = s.serverNow - (t0 + t1) / 2
      setState(prev => (prev && prev.revision === s.revision && prev.phase === s.phase && JSON.stringify(prev) === JSON.stringify(s) ? prev : s))
      setOffline(false)
    } catch (e) {
      if (e instanceof ApiFailure && (e.status === 401 || e.status === 404)) onAuthLost()
      else setOffline(true)
    } finally { busy.current = false }
  }, [roomId, token, onAuthLost])

  useEffect(() => {
    void refresh()
    timer.current = window.setInterval(() => void refresh(), 1000)
    return () => window.clearInterval(timer.current)
  }, [refresh])

  return { state, offline, now, refresh }
}
