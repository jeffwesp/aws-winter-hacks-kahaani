import { memo, useEffect, useRef, useState } from 'react'
import { Bonfire } from './Bonfire'
import './winter.css'

function Weather({still}:{still:boolean}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const canvas=ref.current!, ctx=canvas.getContext('2d')!
    const fire=canvas.parentElement!.querySelector('.bonfire')!
    let frame=0,w=0,h=0,x=0,y=0,d=0,last=0
    const flakes = Array.from({length:95},()=>[Math.random(),Math.random(),Math.random(),Math.random()])
    const sparks = Array.from({length:63},()=>[Math.random(),Math.random(),Math.random(),Math.random()])
    function resize() {
      const bounds=canvas.getBoundingClientRect(), f=fire.getBoundingClientRect()
      const ratio=Math.min(1.5,devicePixelRatio)
      w=bounds.width; h=bounds.height; d=f.width
      canvas.width=w*ratio; canvas.height=h*ratio; ctx.scale(ratio,ratio)
      x=f.left-bounds.left+f.width*.5; y=f.top-bounds.top+f.height*.76
      paint(0)
    }
    function paint(t:number) {
      ctx.clearRect(0,0,w,h)
      flakes.forEach(([a,b,c,e],index)=>{
        if(index > w/12) return
        ctx.globalAlpha=.24+c*.48
        ctx.fillStyle='#f1fcff'
        ctx.beginPath()
        ctx.arc(a*w+Math.sin(b*8+t*.38)*17, ((b*h+t*(6+17*c))%(h+10))-5,.55+e*1.35,0,Math.PI*2)
        ctx.fill()
      })
      if(d) sparks.forEach(([a,b,c,e],i)=>{
        if(w<600 && i>31) return
        const u=(a+t/(1.3+2.1*b))%1
        const cx=x+d*((c-.5)*(.33+.19*u)+.05*Math.sin(7*u+10*b))
        const cy=y-d*(.13+u*(.35+e*.5))
        ctx.globalAlpha=Math.min(1,Math.sin(u*Math.PI)*1.4)
        ctx.fillStyle=b>.56?'#ffed8e':'#ff932e'
        ctx.beginPath()
        ctx.ellipse(cx,cy,.6+d*.004*e,1.2+d*.009*b,Math.sin(a+t)*.75,0,Math.PI*2)
        ctx.fill()
      })
    }
    function tick(t:number) {
      if(t-last>40){ paint(t/1000); last=t }
      frame=requestAnimationFrame(tick)
    }
    const resizeObserver=new ResizeObserver(resize)
    resizeObserver.observe(canvas);resizeObserver.observe(fire)
    resize()
    if(!still) frame=requestAnimationFrame(tick)
    return ()=>{cancelAnimationFrame(frame);resizeObserver.disconnect()}
  },[still])
  return <canvas ref={ref}/>
}

export const WinterScene=memo(function WinterScene({reduced}:{reduced:boolean}) {
  const ref=useRef<HTMLDivElement>(null)
  const [quiet,setQuiet]=useState(()=>document.hidden||matchMedia('(prefers-reduced-motion: reduce)').matches)
  const still=reduced||quiet
  useEffect(()=>{
    const media=matchMedia('(prefers-reduced-motion: reduce)')
    function update(){ setQuiet(media.matches||document.hidden); document.documentElement.classList.toggle('hidden-tab',document.hidden) }
    media.addEventListener('change',update)
    document.addEventListener('visibilitychange',update)
    return ()=>{media.removeEventListener('change',update);document.removeEventListener('visibilitychange',update)}
  },[])
  useEffect(()=>{
    const landscape=ref.current!
    if(still){landscape.style.removeProperty('--pan');return}
    function move(e: PointerEvent) {
      if(e.pointerType==='mouse') landscape.style.setProperty('--pan', (e.clientX/innerWidth-.5)*-12+'px')
    }
    addEventListener('pointermove',move)
    return ()=>removeEventListener('pointermove',move)
  },[still])
  return <div className={`winter ${still?'still':''}`} ref={ref} aria-hidden="true">
    <div className="landscape"/>
    <svg className="crescent" viewBox="0 0 100 100"><path fill="#fff4cb" d="M57 6A41 41 0 0 0 93 65 A46 46 0 1 1 57 6"/></svg>
    <div className="dusk"/>
    <Bonfire still={still}/>
    <Weather still={still}/>
  </div>
})
