import { useState } from 'react'
import { ApiFailure, call } from './api'
import { usePoll } from './usePoll'
import { AudioRound } from './AudioRound'
import { Reveal } from './Reveal'
import { RecapView } from './RecapView'
import { Recorder } from './Recorder'
import { Editor } from './Editor'
import { soundEnabled, enableSound } from './sound'

export function Room({ roomId, token, invite, onLeave }: { roomId: string; token: string; invite?: string; onLeave: () => void }) {
  const { state: s, offline, now, refresh } = usePoll(roomId, token, onLeave)
  const [mode, setMode] = useState<{ kind: 'record' } | { kind: 'edit'; id: string } | null>(null)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)
  const [sound, setSound] = useState(soundEnabled())

  const act = async (path: string, body?: unknown) => {
    setErr('')
    try { await call('POST', `/rooms/${roomId}${path}`, token, body); await refresh() }
    catch (e) { setErr(e instanceof ApiFailure ? e.message : 'Something went wrong') }
  }
  if (!s) return <main className="page"><p role="status">Joining the room…</p></main>

  const host = s.me.role === 'host'
  const link = invite ? `${location.origin}${location.pathname}#/join/${roomId}/${invite}` : ''
  const ready = (s.stories ?? []).filter(x => x.status === 'READY')
  const startRound = (storyId: string) => act('/rounds', { storyId, expectedRevision: s.revision })

  const body = (): React.ReactNode => {
    if (mode?.kind === 'record') return <Recorder roomId={roomId} token={token} onDone={id => { setMode({ kind: 'edit', id }); void refresh() }} />
    if (mode?.kind === 'edit') return <Editor roomId={roomId} token={token} storyId={mode.id} onClose={() => { setMode(null); void refresh() }} />
    switch (s.phase) {
      case 'LOBBY': return <Lobby />
      case 'PLAYING': case 'VOTING': case 'CLOSING':
        return (<>
          <AudioRound s={s} now={now} token={token} refresh={refresh} />
          {host && s.phase === 'CLOSING' && <button className="primary big" onClick={() => void act(`/rounds/${s.roundId}/reveal`)}>Reveal the ending</button>}
        </>)
      case 'REVEAL':
        return (<Reveal s={s}>
          {host && <div className="row">
            {ready.map(x => <button key={x.id} className="primary" onClick={() => void startRound(x.id)}>Play “{x.title}” {x.id === ready[0]?.id ? '(again / next)' : ''}</button>)}
            <button onClick={() => setMode({ kind: 'record' })}>Record another story</button>
            <button onClick={() => void act('/recap')}>Finish and see recap</button>
          </div>}
          {!host && <p className="muted">Waiting for the host…</p>}
        </Reveal>)
      case 'RECAP': return s.recap ? <RecapView recap={s.recap} /> : null
    }
  }

  function Lobby() {
    return (
      <section className="card" aria-labelledby="lobby-h">
        <h2 id="lobby-h">{host ? 'Gather the family' : 'Waiting for the story to begin'}</h2>
        {host && link && (<div>
          <p className="muted">Share this private link. It lets people join as players. Nothing in it lets them act as the host.</p>
          <div className="row"><input readOnly value={link} aria-label="Invite link" onFocus={e => e.currentTarget.select()} />
            <button onClick={() => { void navigator.clipboard?.writeText(link); setCopied(true) }}>{copied ? 'Copied' : 'Copy link'}</button></div></div>)}
        <h3>In the room ({s!.members.length})</h3>
        <ul className="members">{s!.members.map(m => <li key={m.id}>{m.nickname} <span className="muted">{m.role === 'host' ? '· storyteller' : ''}</span></li>)}</ul>
        {!host && <p className="muted">Keep your family call open for reactions. Tap Enable sound so the story can play.</p>}
        {host && (<>
          <h3>Stories</h3>
          <ul className="stories">{(s!.stories ?? []).map(x => (
            <li key={x.id}><span>{x.title ?? 'Untitled'} <span className="badge">{x.status === 'READY' ? 'ready' : x.status.toLowerCase()}</span></span>
              <span className="row"><button onClick={() => setMode({ kind: 'edit', id: x.id })}>{x.status === 'READY' ? 'Edit' : 'Review'}</button>
                {x.status === 'READY' && <button className="primary" disabled={s!.members.length < 2} onClick={() => void startRound(x.id)}>Start round</button>}</span></li>))}
          </ul>
          {s!.members.length < 2 && ready.length > 0 && <p className="muted">Waiting for at least one player to join.</p>}
          <button className="primary" onClick={() => setMode({ kind: 'record' })}>＋ Tell a story</button>
        </>)}
      </section>)
  }

  return (
    <main className="page">
      <header className="top"><strong className="logo">Kahaani</strong>
        <span className="muted">{s.me.nickname}{host ? ' · host' : ''}</span>
        {!sound && <button onClick={() => void enableSound().then(() => setSound(true))}>🔊 Enable sound</button>}
      </header>
      {offline && <div role="alert" className="banner">Reconnecting… your answer and timer are safe.</div>}
      {body()}
      {err && <p role="alert" className="error">{err}</p>}
    </main>
  )
}
