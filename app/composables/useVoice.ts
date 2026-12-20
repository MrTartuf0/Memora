/*
 * La voce del professore nella simulazione orale: il dispositivo legge la domanda ad alta voce
 * con la sintesi vocale del sistema (gratis, senza account, funziona anche offline se la voce è scaricata).
 * Su Android le voci si scelgono e si scaricano da Impostazioni → Sintesi vocale.
 */

const italianVoices = ref<SpeechSynthesisVoice[]>([])
let listening = false
let seq = 0

const supported = () => typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window

function loadVoices() {
  italianVoices.value = window.speechSynthesis.getVoices().filter(v => v.lang?.toLowerCase().replace('_', '-').startsWith('it'))
}

function listen() {
  if (listening || !supported()) return
  listening = true
  loadVoices()
  window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices)
}

const MALE = /giuseppe|diego|cosimo|luca|paolo|benigno|gianni|roberto|marco|andrea|alessio|riccardo/i

/**
 * Quanto suona naturale una voce, dal nome: le voci neurali di Edge, le Premium di Apple e quelle online di Google
 * sono quasi umane; quelle compatte di sistema e le Eloquence di macOS (Eddy, Flo, Reed…) sono robotiche.
 */
export function voiceQuality(v: Pick<SpeechSynthesisVoice, 'name' | 'localService'>): number {
  const name = v.name
  let score = 0
  if (/natural|neural/i.test(name)) score = 100
  else if (/premium/i.test(name)) score = 95
  else if (/enhanced|migliorat|avanzat|siri/i.test(name)) score = 85
  else if (/google/i.test(name) && !v.localService) score = 80
  else if (/network|online/i.test(name) || !v.localService) score = 60
  if (/eddy|flo\b|grandma|grandpa|nonna|nonno|reed|rocko|sandy|shelley|eloquence|espeak|compact/i.test(name)) score -= 60
  if (MALE.test(name)) score += 8
  return score
}

/** le voci italiane dalla più naturale alla più robotica */
export function rankVoices<T extends Pick<SpeechSynthesisVoice, 'name' | 'localService'>>(list: T[]): T[] {
  return [...list].sort((a, b) => voiceQuality(b) - voiceQuality(a))
}

/** la voce scelta nelle impostazioni, altrimenti la più naturale tra quelle italiane */
function pickVoice(preferred: string): SpeechSynthesisVoice | undefined {
  const list = italianVoices.value
  if (preferred) {
    const chosen = list.find(v => v.voiceURI === preferred)
    if (chosen) return chosen
  }
  return rankVoices(list)[0]
}

const ORDINALS = ['Prima', 'Seconda', 'Terza', 'Quarta', 'Quinta', 'Sesta', 'Settima', 'Ottava', 'Nona', 'Decima']
const NEXT = ['Bene.', 'Va bene.', 'D\'accordo.', 'Passiamo alla prossima.']

/** come la direbbe il professore: "Buongiorno. Prima domanda." … "Ultima domanda." */
export function professorIntro(index: number, total: number): string {
  if (total <= 1) return 'Buongiorno.'
  if (index === 0) return 'Buongiorno. Prima domanda.'
  if (index === total - 1) return `${NEXT[(index - 1) % NEXT.length]} Ultima domanda.`
  return `${NEXT[(index - 1) % NEXT.length]} ${ORDINALS[index] ?? `Domanda ${index + 1}`} domanda.`.replace(/Domanda (\d+) domanda/, 'Domanda $1')
}

export function useVoice() {
  const store = useMemora()
  const speaking = ref(false)
  if (supported()) listen()

  /** legge il testo; onEnd arriva quando ha finito, anche se la voce non c'è o si interrompe */
  function speak(text: string, opts: { onEnd?: () => void } = {}) {
    const done = opts.onEnd ?? (() => {})
    if (!supported() || !text.trim()) {
      done()
      return false
    }
    const synth = window.speechSynthesis
    const mine = ++seq
    synth.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'it-IT'
    const voice = pickVoice(store.state.settings.voiceURI)
    if (voice) u.voice = voice
    // velocità e tono naturali: abbassarli fa suonare la voce più finta
    u.rate = 1
    u.pitch = 1
    let finished = false
    const end = () => {
      if (finished) return
      finished = true
      if (mine === seq) speaking.value = false
      if (mine === seq) done()
    }
    u.onstart = () => { if (mine === seq) speaking.value = true }
    u.onend = end
    u.onerror = end
    synth.speak(u)
    // se il browser non parte (voce assente, permessi), il cronometro non deve restare fermo
    setTimeout(() => { if (!synth.speaking && !synth.pending) end() }, 1500)
    return true
  }

  function stop() {
    seq++
    speaking.value = false
    if (supported()) window.speechSynthesis.cancel()
  }

  /** le voci italiane del dispositivo, dalla più naturale */
  const ranked = computed(() => rankVoices(italianVoices.value))

  return { supported: supported(), voices: ranked, speak, stop, speaking }
}
