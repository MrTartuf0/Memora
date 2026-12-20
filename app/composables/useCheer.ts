import type { Grade } from '~/utils/types'

/*
 * Il riscontro a ogni voto, come sui quaderni giapponesi corretti dal maestro:
 * un segno a penna rossa sulla carta (fiore, cerchio, triangolo, croce), coriandoli di carta per le risposte giuste,
 * una vibrazione e, se accesi, due note. Premia il ripasso fatto bene, non il tempo passato nell'app.
 */

type Point = { x: number, y: number }

/** quanto resta il segno sulla carta prima della prossima (il fiore si disegna con più calma) */
const MARK_MS: Record<Grade, number> = { 1: 600, 2: 540, 3: 600, 4: 820 }

const HAPTIC: Record<Grade | 'milestone' | 'finish', number | number[]> = {
  1: [30, 60, 30],
  2: 22,
  3: 14,
  4: [12, 50, 18],
  milestone: [14, 40, 14, 40, 28],
  finish: [20, 60, 20],
}

/** il dispositivo chiede di ridurre il movimento (Accessibilità › Riduci movimento) */
export function reduceMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

const HINT_STILL = 'memora:v1:hint-motion'

// ---------- coriandoli di carta (un solo canvas per tutta l'app) ----------

interface Bit {
  x: number
  y: number
  vx: number
  vy: number
  rot: number
  spin: number
  flip: number
  flipSpeed: number
  sway: number
  w: number
  h: number
  round: boolean
  color: string
  age: number
}

const MAX_BITS = 260
let canvas: HTMLCanvasElement | null = null
let ctx: CanvasRenderingContext2D | null = null
let bits: Bit[] = []
let frame = 0
let last = 0
let dpr = 1

function fitCanvas() {
  if (!canvas) return
  dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(window.innerWidth * dpr)
  canvas.height = Math.round(window.innerHeight * dpr)
}

function ensureCanvas() {
  if (canvas) return true
  canvas = document.createElement('canvas')
  canvas.className = 'confetti'
  canvas.setAttribute('aria-hidden', 'true')
  Object.assign(canvas.style, {
    position: 'fixed',
    inset: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
    zIndex: '80',
  })
  ctx = canvas.getContext('2d')
  if (!ctx) {
    canvas = null
    return false
  }
  document.body.appendChild(canvas)
  fitCanvas()
  window.addEventListener('resize', fitCanvas)
  return true
}

/** i colori dell'astuccio: evidenziatori tenui e un po' di rosso della penna */
function palette() {
  const css = getComputedStyle(document.documentElement)
  const names = ['--mild-yellow', '--mild-pink', '--mild-blue', '--mild-green', '--mild-violet', '--mild-orange', '--pen-red']
  const colors = names.map(n => css.getPropertyValue(n).trim()).filter(Boolean)
  return colors.length ? colors : ['#f2d266', '#eca5b7', '#92c1e5', '#a4d297']
}

function makeBit(x: number, y: number, vx: number, vy: number, colors: string[]): Bit {
  const round = Math.random() < 0.42
  const size = 6 + Math.random() * 4
  return {
    x,
    y,
    vx,
    vy,
    rot: Math.random() * Math.PI * 2,
    spin: (Math.random() - 0.5) * 9,
    flip: Math.random() * Math.PI * 2,
    flipSpeed: 5 + Math.random() * 7,
    sway: Math.random() * Math.PI * 2,
    w: round ? size : size * 0.72,
    h: round ? size : size * 1.9,
    round,
    color: colors[Math.floor(Math.random() * colors.length)]!,
    age: 0,
  }
}

function add(list: Bit[]) {
  bits.push(...list)
  if (bits.length > MAX_BITS) bits.splice(0, bits.length - MAX_BITS)
  if (!frame) {
    last = performance.now()
    frame = requestAnimationFrame(step)
  }
}

const GRAVITY = 700
const DRAG = 2.4 // la carta frena nell'aria: i coriandoli salgono, si fermano e scendono ondeggiando

function step(now: number) {
  if (!ctx || !canvas) return
  const dt = Math.min(0.034, (now - last) / 1000)
  last = now
  const w = window.innerWidth
  const h = window.innerHeight
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  const damp = Math.exp(-DRAG * dt)
  bits = bits.filter((b) => {
    b.age += dt
    b.vy += GRAVITY * dt
    b.vx *= damp
    b.vy *= damp
    b.x += (b.vx + Math.sin(b.age * 3 + b.sway) * 26) * dt
    b.y += b.vy * dt
    b.rot += b.spin * dt
    b.flip += b.flipSpeed * dt
    if (b.y > h + 30 || b.age > 4.2) return false
    const fade = Math.min(1, (4.2 - b.age) / 0.5)
    ctx!.save()
    ctx!.globalAlpha = fade
    ctx!.translate(b.x, b.y)
    ctx!.rotate(b.rot)
    ctx!.scale(1, Math.max(0.12, Math.abs(Math.cos(b.flip))))
    ctx!.fillStyle = b.color
    if (b.round) {
      ctx!.beginPath()
      ctx!.arc(0, 0, b.w / 2, 0, Math.PI * 2)
      ctx!.fill()
    }
    else {
      ctx!.fillRect(-b.w / 2, -b.h / 2, b.w, b.h)
    }
    ctx!.restore()
    return true
  })
  if (bits.length) {
    frame = requestAnimationFrame(step)
  }
  else {
    frame = 0
    ctx.clearRect(0, 0, w, h)
  }
}

/** uno spruzzo di coriandoli verso l'alto, dal tasto premuto */
function burst(from: Point, amount: number) {
  if (!ensureCanvas()) return
  const colors = palette()
  const list: Bit[] = []
  for (let i = 0; i < amount; i++) {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.25
    const speed = 1000 + Math.random() * 800
    list.push(makeBit(from.x + (Math.random() - 0.5) * 24, from.y, Math.cos(angle) * speed, Math.sin(angle) * speed, colors))
  }
  add(list)
}

/** una pioggia di coriandoli dall'alto, per i traguardi */
function rain(amount: number) {
  if (!ensureCanvas()) return
  const colors = palette()
  const list: Bit[] = []
  for (let i = 0; i < amount; i++) {
    const x = Math.random() * window.innerWidth
    const y = -20 - Math.random() * window.innerHeight * 0.4
    list.push(makeBit(x, y, (Math.random() - 0.5) * 140, 40 + Math.random() * 140, colors))
  }
  add(list)
}

function centerOf(el?: Element | null): Point {
  const r = el?.getBoundingClientRect()
  if (r && r.width) return { x: r.left + r.width / 2, y: r.top + r.height * 0.3 }
  return { x: window.innerWidth / 2, y: window.innerHeight * 0.75 }
}

// ---------- vibrazione e suoni ----------

function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern)
  }
  catch { /* il browser non vibra: pazienza */ }
}

type Note = [freq: number, at: number, length: number, wave?: OscillatorType]
const TUNES: Record<Grade | 'milestone' | 'finish', Note[]> = {
  4: [[784, 0, 0.1], [1046.5, 0.07, 0.1], [1568, 0.14, 0.24]],
  3: [[880, 0, 0.12], [1318.5, 0.07, 0.2]],
  2: [[523.25, 0, 0.16, 'triangle']],
  1: [[311.1, 0, 0.12, 'triangle'], [233.1, 0.09, 0.22, 'triangle']],
  milestone: [[1046.5, 0, 0.1], [1318.5, 0.08, 0.1], [1568, 0.16, 0.1], [2093, 0.24, 0.28]],
  finish: [[784, 0, 0.12], [987.8, 0.1, 0.12], [1174.7, 0.2, 0.12], [1568, 0.3, 0.34]],
}

let audio: AudioContext | null = null
function play(tune: Note[]) {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    audio ??= new Ctx()
    if (audio.state === 'suspended') void audio.resume()
    const t0 = audio.currentTime + 0.01
    for (const [freq, at, length, wave] of tune) {
      const osc = audio.createOscillator()
      const gain = audio.createGain()
      osc.type = wave ?? 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, t0 + at)
      gain.gain.exponentialRampToValueAtTime(0.08, t0 + at + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + length)
      osc.connect(gain).connect(audio.destination)
      osc.start(t0 + at)
      osc.stop(t0 + at + length + 0.03)
    }
  }
  catch { /* niente audio: resta il segno sulla carta */ }
}

// ---------- quello che usano le pagine ----------

export function useCheer() {
  const store = useMemora()
  const { show } = useToast()
  const settings = () => store.state.settings
  const effects = computed(() => settings().effects)

  /** niente coriandoli: il dispositivo chiede meno movimento e nelle impostazioni non li hai voluti lo stesso */
  const still = () => reduceMotion() && !settings().motionAnyway

  /** la prima volta lo dico, così i coriandoli che mancano non sembrano un guasto */
  function explainStill() {
    try {
      if (localStorage.getItem(HINT_STILL)) return
      localStorage.setItem(HINT_STILL, '1')
    }
    catch {
      return
    }
    show('Niente coriandoli: il dispositivo chiede di ridurre il movimento. Puoi accenderli nelle impostazioni, in Dopo ogni voto', 6500)
  }

  /** dopo un voto: vibrazione, suono e, per le risposte giuste, coriandoli dal tasto premuto */
  function answer(grade: Grade, from?: Element | null) {
    if (settings().haptics) vibrate(HAPTIC[grade])
    if (settings().sounds) play(TUNES[grade])
    if (!settings().effects || grade < 3) return
    if (still()) return explainStill()
    burst(centerOf(from), grade === 4 ? 44 : 22)
  }

  /** una serie di risposte giuste di fila */
  function milestone() {
    if (settings().haptics) vibrate(HAPTIC.milestone)
    if (settings().sounds) play(TUNES.milestone)
    if (settings().effects && !still()) rain(90)
  }

  /** pila finita: più coriandoli se è andata bene (ratio = quota di risposte giuste) */
  function finish(ratio: number) {
    if (settings().haptics) vibrate(HAPTIC.finish)
    if (settings().sounds) play(TUNES.finish)
    if (settings().effects && !still()) rain(ratio >= 0.8 ? 150 : ratio >= 0.5 ? 90 : 45)
  }

  return { effects, answer, milestone, finish, markMs: (g: Grade) => MARK_MS[g] }
}
