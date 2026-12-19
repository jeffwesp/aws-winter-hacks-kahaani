// The user gesture that creates/joins the room also unlocks the story player.
// The fireplace is opt-in and entirely separate from the storyteller's voice.
const voice = new Audio()
voice.crossOrigin = 'anonymous'
voice.preload = 'auto'
let audio: AudioContext | undefined
let analyser: AnalyserNode | undefined
let bed: GainNode | undefined
let quiet = false
let enabled = false
let unlocked = false

function context() {
  if (!audio) {
    audio = new AudioContext()
    analyser = audio.createAnalyser()
    analyser.fftSize = 1024
    audio.createMediaElementSource(voice).connect(analyser).connect(audio.destination)
  }
  return audio
}

export const soundEnabled = () => unlocked
export const meter = () => analyser
export const position = () => voice.duration ? voice.currentTime / voice.duration : 0
export async function enableSound() {
  if (!unlocked && !voice.src) {
    // A short silent PCM file allows subsequent scheduled playback on mobile.
    const { encodeWav } = await import('./wav')
    if (!voice.src) {
      const silence = URL.createObjectURL(encodeWav(new Float32Array(800)))
      voice.src = silence
      void voice.play().catch(()=>{}).finally(()=>URL.revokeObjectURL(silence))
    }
  }
  try { await context().resume(); unlocked = true }
  catch { unlocked = false }
}
export function load(url:string) {
  if (url && voice.src !== url) { voice.src = url; voice.load() }
}
export function stop() { voice.pause() }
export async function play(from=0) {
  try {
    if (audio?.state === 'suspended') await audio.resume()
    voice.currentTime = from
    await voice.play()
    return true
  } catch { return false }
}
export function onEnded(fn:()=>void) { voice.onended=fn }
function mix() {
  if (bed && audio) bed.gain.setTargetAtTime(enabled && !quiet && voice.paused && !document.hidden ? .155 : 0, audio.currentTime, .08)
}
voice.addEventListener('play',mix)
voice.addEventListener('pause',mix)
document.addEventListener('visibilitychange',mix)
export function hush(value:boolean){ quiet=value; mix() }

export function ambience(value:boolean) {
  enabled = value
  if (enabled && !bed) {
    const ctx=context()
    void ctx.resume()
    const buffer = ctx.createBuffer(1,ctx.sampleRate*9,ctx.sampleRate)
    const pcm=buffer.getChannelData(0)
    let rumble=0, crack=0
    for(let i=0;i<pcm.length;i++) {
      const noise=Math.random()*2-1
      rumble=rumble*.985+noise*.026
      if(Math.random()<.000115) crack=Math.random()*.57
      pcm[i]=rumble+noise*(crack+.012)
      crack*=.989
    }
    bed=ctx.createGain()
    bed.gain.value=0
    const src=ctx.createBufferSource()
    src.buffer=buffer; src.loop=true; src.connect(bed).connect(ctx.destination); src.start()
  }
  mix()
}

export function chime(high=false){
  if(!audio || !enabled || quiet || !voice.paused || document.hidden) return
  const ctx=audio
  for(const [i,f] of (high?[523,784,1046]:[440,659]).entries()) {
    const at=ctx.currentTime+i*.09,osc=ctx.createOscillator(),gain=ctx.createGain()
    osc.frequency.value=f
    gain.gain.setValueAtTime(0,at)
    gain.gain.linearRampToValueAtTime(.043,at+.016)
    gain.gain.exponentialRampToValueAtTime(.0001,at+.75)
    osc.connect(gain).connect(ctx.destination)
    osc.start(at);osc.stop(at+.8)
  }
}
