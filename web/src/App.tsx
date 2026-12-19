import { useCallback, useEffect, useState } from 'react'
import { Home } from './Home'
import { Room } from './Room'
import { loadSession } from './api'

const parse = () => location.hash.replace(/^#\/?/, '').split('/')

export default function App() {
  const [parts, setParts] = useState(parse())
  const [notice, setNotice] = useState('')
  useEffect(() => { const f = () => setParts(parse()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  const leave = useCallback(() => { setNotice('Your session ended. Join again with the invite link.'); location.hash = '#/' }, [])

  if (parts[0] === 'room' && parts[1]) {
    const sess = loadSession(parts[1])
    if (sess) return <Room key={parts[1]} roomId={parts[1]} token={sess.token} invite={sess.invite} onLeave={leave} />
    return <Home notice="Open the invite link you were sent to join this room." />
  }
  if (parts[0] === 'join' && parts[1] && parts[2]) {
    const sess = loadSession(parts[1])
    if (sess) { location.hash = `#/room/${parts[1]}`; return null }
    return <Home joinRoom={parts[1]} invite={parts[2]} />
  }
  return <Home notice={notice} />
}
