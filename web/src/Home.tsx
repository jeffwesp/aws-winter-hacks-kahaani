import { useState } from 'react'
import { ApiFailure, call, saveSession } from './api'

export function Home({ joinRoom, invite, notice }: { joinRoom?: string; invite?: string; notice?: string }) {
  const [nick, setNick] = useState('')
  const [err, setErr] = useState(notice ?? '')
  const [busy, setBusy] = useState(false)

  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    try {
      if (joinRoom) {
        const r = await call<{ roomId: string; session: string }>('POST', `/rooms/${joinRoom}/join`, undefined, { nickname: nick, invite })
        saveSession(r.roomId, r.session)
        location.hash = `#/room/${r.roomId}`
      } else {
        const r = await call<{ roomId: string; session: string; invite: string }>('POST', '/rooms', undefined, { nickname: nick })
        saveSession(r.roomId, r.session, r.invite)
        location.hash = `#/room/${r.roomId}`
      }
    } catch (x) { setErr(x instanceof ApiFailure ? x.message : 'Could not reach Kahaani. Check your connection.') } finally { setBusy(false) }
  }

  return (
    <main className="page hero">
      <div className="moon" aria-hidden="true" />
      <h1>Kahaani</h1>
      <p className="tag">The game ends. The stories stay.</p>
      <p className="lead">Record a winter memory. Pause before the surprise. Let everyone guess, then play the ending in the storyteller’s own voice.</p>
      <form onSubmit={go} className="card">
        <h2>{joinRoom ? 'Join the family room' : 'Start a room'}</h2>
        <label>Your nickname<input value={nick} onChange={e => setNick(e.target.value)} maxLength={24} required autoFocus /></label>
        <button className="primary" disabled={busy || !nick.trim()}>{joinRoom ? 'Join' : 'Create room'}</button>
        {err && <p role="alert" className="error">{err}</p>}
      </form>
    </main>
  )
}
