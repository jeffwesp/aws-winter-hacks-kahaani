import { memo, useEffect, useRef } from 'react'

// Coordinates in the fire's local space. Flame roots stay attached to the coals.
const flames = [
  [195,265,80,222,16], [166,262,57,160,-37], [240,267,63,151,24],
  [134,265,37,107,-31], [254,268,46,88,35], [213,263,64,191,-20],
  [167,267,48,118,-7], [235,268,45,130,14], [146,274,34,64,-25],
  [198,268,64,135,7], [220,266,43,94,17], [184,271,36,76,-23],
  [203,276,48,88,-5], [237,273,36,50,12], [161,272,32,42,-15]
]

function tongue(i: number, time: number) {
  const [x,y,w,length,lean] = flames[i]
  const q = time*(3.5 + i%4) + 13*i
  const h = length * (.95 + .08*Math.sin(q) + .055*Math.sin(2.7*q + i))
  const a = w * (.19*Math.sin(q+1.1) + .12*Math.sin(q*.6))
  const b = lean + w*(.21*Math.cos(q*.81) + .17*Math.cos(time*2.6))
  return `M${x-w*.6} ${y}
    C${x-w} ${y-h*.49} ${x+a+w*.27} ${y-h*.42} ${x-w*.21+a} ${y-h*.74}
    Q${x-w*.3+a} ${y-h*.84} ${x+b} ${y-h}
    C${x+b-w*.39} ${y-h*.72} ${x+w*.79+a} ${y-h*.57} ${x+w*.53} ${y-h*.24}
    Q${x+w*.52} ${y+h*.12} ${x-w*.6} ${y}`
}

function Wood({x,y,angle,scale,flip=false}: {x:number;y:number;angle:number;scale:number;flip?:boolean}) {
  return <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${flip?-scale:scale} ${scale})`}>
    <path fill="url(#bark)" stroke="#2d1520" strokeWidth="2" d="M0 0L48 -2 96 0 145 -4Q163 5 147 37L100 38 80 42 0 40Z"/>
    <path fill="#ff9439" d="M0 1L47 -3 81 -1 146 -5 122 0 82 2 100 3 32 7Z"/>
    <path fill="#421c1d" d="M8 18L46 15 104 19 81 21 109 23 55 25ZM48 34L99 27 88 31 142 30 79 36Z"/>
    <path stroke="#ff7326" strokeWidth="2.2" d="M16 8L47 12 91 10M79 27L114 25 121 21 153 19M124 32L136 29 145 30" fill="none"/>
    <path d="M57 5L55 17 51 21 54 30M114 0L110 8 113 17" fill="none" stroke="#351c28" strokeWidth="3"/>
    <ellipse cx="1" cy="20" rx="18" ry="21" fill="#2c1720"/>
    <ellipse cx="0" cy="20" rx="14" ry="17" fill="#9f492a" stroke="#e37935" strokeWidth="2"/>
    <path fill="none" stroke="#532428" strokeWidth="2.4" d="M8 13C-5 -2 -18 27 0 31C14 32 12 12 1 14C-7 14 -4 28 3 22L1 19M-4 38L0 28M-14 9L-6 16"/>
  </g>
}

function Stones({front=false}) {
  return Array.from({length:9},(_,i) => {
    const p = (i + (front ? .5 : 9.5))*Math.PI/9
    const x = 200+Math.cos(p)*137, y = 289+Math.sin(p)*38
    const size = .7+.2*Math.sin(i*9) + Math.abs(Math.sin(p))*.34
    return <g key={i} transform={`translate(${x} ${y}) rotate(${Math.sin(i*2)*10}) scale(${(i%2?-1:1)*size} ${size})`}>
      <path fill="#151529" d="M-29 0L-23 -13 -3 -19 19 -14 29 1 21 12 -12 15 -26 10Z"/>
      <path fill="url(#rock)" d="M-29 0L-23 -13 -3 -19 19 -14 29 1 9 8 -15 10Z"/>
      <path fill="#f49856" d="M-25 -7L-20 -14 -3 -19 18 -14 21 -8 -1 -4 -12 -8Z"/>
      <path fill="#ffce7b" d="M-22 -12L-3 -20 16 -15 0 -15 -8 -10Z"/>
      <path fill="#783427" d="M-21 -5L-12 -8 5 -4 -4 0 -24 1Z"/>
    </g>
  })
}

export const Bonfire = memo(function Bonfire({still}: {still:boolean}) {
  const group = useRef<SVGGElement>(null)
  useEffect(() => {
    if (still || !group.current) return
    const paths = [...group.current.children]
    let last = 0, frame = 0
    function draw(t:number) {
      if (t-last > 35) {
        paths.forEach((path,i) => path.setAttribute('d', tongue(i,t/1000)))
        last = t
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  },[still])

  return <div className="bonfire">
    <div className="hearth-light"/><div className="heat"/>
    <svg viewBox="0 0 400 360" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="bark" x2="0" y2="1">
          <stop stopColor="#ff9f41"/><stop offset=".18" stopColor="#ac4620"/><stop offset=".54" stopColor="#71271a"/><stop offset=".84" stopColor="#31151e"/><stop offset="1" stopColor="#141322"/>
        </linearGradient>
        <linearGradient id="rock" x2="0" y2="1">
          <stop stopColor="#e4662a"/><stop offset=".58" stopColor="#542125"/><stop offset="1" stopColor="#21192a"/>
        </linearGradient>
        {['#ff481d','#ff891b','#ffcf38','#fff68c'].map((color,i) =>
          <linearGradient key={i} id={`tongue${i}`} x2="0" y2="1">
            <stop stopColor={color}/><stop offset="1" stopColor={['#ff8422','#ffcb22','#ffff8c','#ffffe1'][i]}/>
          </linearGradient>)}
      </defs>
      <ellipse cx="200" cy="305" rx="155" ry="40" fill="#2b1735" opacity=".45"/>
      <ellipse cx="200" cy="298" rx="143" ry="34" fill="#561d17"/>
      <Stones/>
      <Wood x={112} y={251} angle={7} scale={1.14}/>
      <Wood x={277} y={249} angle={-11} scale={1.15} flip/>
      <ellipse cx="200" cy="280" rx="114" ry="27" fill="#ff6415"/>
      <g ref={group}>
        {flames.map((_,i)=><path key={i} fill={`url(#tongue${i<5?0:i<9?1:i<12?2:3})`} d={tongue(i,0)}/>)}
      </g>
      <Wood x={90} y={265} angle={12} scale={1.15}/>
      <Wood x={306} y={267} angle={-13} scale={1.1} flip/>
      <Wood x={138} y={291} angle={-17} scale={.83}/>
      <Stones front/>
    </svg>
  </div>
})
