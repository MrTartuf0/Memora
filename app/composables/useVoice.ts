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
const NATURAL = /natural|neural|enhanced|premium|online/i

/** la voce scelta nelle impostazioni, altrimenti una voce italiana: meglio maschile e naturale, come un professore */
function pickVoice(preferred: string): SpeechSynthesisVoice | undefined {
  const list = italianVoices.value
  if (preferred) {
    const chosen = list.find(v => v.voiceURI === preferred)
    if (chosen) return chosen
  }
  return list.find(v => NATURAL.test(v.name) && MALE.test(v.name))
    ?? list.find(v => MALE.test(v.name))
    ?? list.find(v => NATURAL.test(v.name))
    ?? list.find(v => v.localService)
    ?? list[0]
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
    u.rate = 0.96
    u.pitch = 0.92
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

  return { supported: supported(), voices: italianVoices, speak, stop, speaking }
}
