<script setup lang="ts">
import type { CardData, Grade, SourceRef } from '~/utils/types'

const route = useRoute()
const store = useMemora()
const { show } = useToast()
const cheer = useCheer()
const dispense = useDispense()
const voice = useVoice()
onBeforeUnmount(() => voice.stop())

// il professore legge la domanda ad alta voce (si accende e spegne qui e nelle impostazioni)
const professor = computed({
  get: () => store.state.settings.professor,
  set: (v: boolean) => store.updateSettings({ professor: v }),
})
const withVoice = computed(() => professor.value && voice.supported)
onMounted(() => { void dispense.preload(deckId.value) })

const readTarget = ref<SourceRef | null>(null)
function onRead(target: SourceRef) {
  const result = dispense.open(deckId.value, target)
  if (result === 'missing') readTarget.value = target
  else if (result === 'blocked') show('Il browser ha bloccato la nuova scheda: consenti le finestre per questo sito')
}

const deckId = computed(() => String(route.params.id))
const deck = computed(() => store.getDeck(deckId.value))
const tag = computed(() => (typeof route.query.tag === 'string' ? route.query.tag : null))

useHead({ title: 'Simulazione orale – Memora' })

const pool = computed<CardData[]>(() => {
  const cards = deck.value?.cards ?? []
  return tag.value ? cards.filter(c => c.tags?.includes(tag.value!)) : cards
})

type Phase = 'setup' | 'run' | 'done'
type Verdict = 1 | 2 | 3

const phase = ref<Phase>('setup')
const count = ref(store.state.settings.examCount)
const picked = ref<string[]>([])
const index = ref(0)
const revealed = ref(false)
const verdicts = reactive<Record<string, Verdict>>({})

const maxCount = computed(() => Math.max(1, pool.value.length))
watch(maxCount, (m) => { if (count.value > m) count.value = m }, { immediate: true })

const current = computed(() => {
  const id = picked.value[index.value]
  return id ? deck.value?.cards.find(c => c.id === id) : undefined
})
const numberOf = (card: CardData) => (deck.value ? deck.value.cards.indexOf(card) + 1 : undefined)
const tagIndexOf = (card: CardData) => {
  const t = card.tags?.[0]
  return t && deck.value ? deck.value.tags.indexOf(t) : -1
}

// cronometro: quanto ci metti a rispondere a voce
const elapsed = ref(0)
let timer: ReturnType<typeof setInterval> | undefined
function startTimer() {
  stopTimer()
  elapsed.value = 0
  timer = setInterval(() => { elapsed.value++ }, 1000)
}
function stopTimer() {
  if (timer) clearInterval(timer)
  timer = undefined
}
onBeforeUnmount(stopTimer)
const clock = computed(() => `${Math.floor(elapsed.value / 60)}:${String(elapsed.value % 60).padStart(2, '0')}`)

// ---- registrazione: rispondi a voce, poi ti riascolti ----
const { supported: canRecord, recording, seconds: recSeconds, start: startRec, stop: stopRec } = useRecorder()
interface Take { url: string, seconds: number }
const takes = reactive<Record<string, Take>>({})
const audio = ref<HTMLAudioElement | null>(null)
const playing = ref<string | null>(null)

function dropTakes() {
  audio.value?.pause()
  for (const id of Object.keys(takes)) {
    URL.revokeObjectURL(takes[id]!.url)
    delete takes[id]
  }
}
onBeforeUnmount(dropTakes)

async function saveTake() {
  const card = current.value
  const take = await stopRec()
  if (!take || !card) return
  if (takes[card.id]) URL.revokeObjectURL(takes[card.id]!.url)
  takes[card.id] = { url: URL.createObjectURL(take.blob), seconds: take.seconds }
}

async function toggleRec() {
  if (recording.value) {
    await saveTake()
    return
  }
  audio.value?.pause()
  // la voce del professore non deve finire nella registrazione
  if (voice.speaking.value) {
    voice.stop()
    if (!timer) startTimer()
  }
  const error = await startRec()
  if (error === 'denied') show('Per registrarti serve il permesso del microfono: lo concedi dalle impostazioni del browser')
  else if (error) show('Non trovo un microfono da usare')
}

function play(id: string) {
  const a = audio.value
  const take = takes[id]
  if (!a || !take) return
  if (playing.value === id && !a.paused) {
    a.pause()
    return
  }
  a.src = take.url
  a.currentTime = 0
  a.play().then(() => { playing.value = id }).catch(() => show('Non riesco a riprodurre la registrazione'))
}

function start() {
  dropMark()
  dropTakes()
  picked.value = shuffle(pool.value).slice(0, count.value).map(c => c.id)
  for (const k of Object.keys(verdicts)) delete verdicts[k]
  index.value = 0
  revealed.value = false
  phase.value = 'run'
  ask()
}

/** mostra la domanda: se c'è il professore la legge, e il cronometro parte quando ha finito di parlare */
function ask() {
  const card = current.value
  if (!card) return
  if (!withVoice.value) return startTimer()
  stopTimer()
  elapsed.value = 0
  voice.speak(`${professorIntro(index.value, picked.value.length)} ${plainText(card.front)}`, { onEnd: startTimer })
}

/** "Può ripetere la domanda?" */
function repeatQuestion() {
  const card = current.value
  if (!card) return
  if (!timer) startTimer()
  voice.speak(plainText(card.front))
}

async function reveal() {
  voice.stop()
  if (revealed.value) return
  stopTimer()
  if (recording.value) await saveTake()
  revealed.value = true
}

const VERDICTS: { value: Verdict, label: string }[] = [
  { value: 1, label: 'Non la sapevo' },
  { value: 2, label: 'Parziale' },
  { value: 3, label: 'La sapevo' },
]
const STAMP: Record<Verdict, string> = { 1: 'non saputa', 2: 'parziale', 3: 'saputa' }

// il segno a penna rossa resta un attimo sulla carta, poi si passa alla domanda dopo
const mark = ref<Grade | null>(null)
let markTimer: ReturnType<typeof setTimeout> | undefined
let pendingNext: (() => void) | null = null
function dropMark() {
  clearTimeout(markTimer)
  pendingNext = null
  mark.value = null
}
function flushMark() {
  const next = pendingNext
  dropMark()
  next?.()
}
onBeforeUnmount(dropMark)

function judge(v: Verdict, from?: EventTarget | null) {
  if (mark.value) return flushMark()
  const card = current.value
  if (!card) return
  verdicts[card.id] = v
  audio.value?.pause()
  store.review(deckId.value, card.id, v)
  cheer.answer(v, from instanceof Element ? from : document.querySelector(`.verdicts .grade[data-grade="${v}"]`))

  const next = () => {
    if (index.value + 1 < picked.value.length) {
      index.value++
      revealed.value = false
      ask()
    }
    else {
      phase.value = 'done'
      if (results.value.length) cheer.finish(known.value / results.value.length)
      if (withVoice.value) voice.speak(known.value === results.value.length ? 'Molto bene. Abbiamo finito.' : 'Grazie, abbiamo finito.')
    }
  }
  if (!cheer.effects.value) return next()
  mark.value = v
  pendingNext = next
  markTimer = setTimeout(flushMark, cheer.markMs(v))
}

const results = computed(() => picked.value
  .map(id => ({ card: deck.value?.cards.find(c => c.id === id), verdict: verdicts[id] }))
  .filter((r): r is { card: CardData, verdict: Verdict } => !!r.card && !!r.verdict))
const known = computed(() => results.value.filter(r => r.verdict === 3).length)
const toReview = computed(() => results.value.filter(r => r.verdict < 3).map(r => r.card.id))

function onKey(e: KeyboardEvent) {
  if (phase.value !== 'run' || readTarget.value || e.metaKey || e.ctrlKey || e.altKey) return
  if (!revealed.value && (e.key === ' ' || e.key === 'Enter')) {
    e.preventDefault()
    reveal()
  }
  else if (revealed.value && ['1', '2', '3'].includes(e.key)) {
    e.preventDefault()
    judge(Number(e.key) as Verdict)
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const backTo = computed(() => ({ path: `/deck/${deckId.value}`, query: tag.value ? { tag: tag.value } : {} }))
</script>

<template>
  <main class="study exam">
    <header class="study-bar">
      <NuxtLink :to="backTo" class="icon-btn" aria-label="Chiudi la simulazione"><Icon name="close" /></NuxtLink>
      <div class="study-title">
        <span class="study-mode">Simulazione orale</span>
        <span v-if="phase === 'run'" class="study-count">Domanda {{ index + 1 }} di {{ picked.length }}</span>
      </div>
      <span />
    </header>

    <section v-if="!deck" class="exam-page">
      <h1 class="page-title">Mazzo non trovato</h1>
      <p><NuxtLink to="/" class="btn btn-primary">Vai alla scrivania</NuxtLink></p>
    </section>

    <section v-else-if="phase === 'setup'" class="exam-page">
      <h1 class="page-title">Come all'orale</h1>
      <p class="lead">
        Pesco delle carte a caso da <strong>{{ deck.title }}</strong><template v-if="tag"> (solo {{ tag }})</template>.
        Rispondi ad alta voce prima di girarle, poi giudica tu come è andata.
        <template v-if="canRecord">Se vuoi, registrati: dopo ti riascolti e confronti con la risposta.</template>
      </p>

      <div class="deal" aria-hidden="true" :style="{ '--deck': `var(--deck-${deck.color})` }">
        <span v-for="n in Math.min(count, 5)" :key="n" class="deal-card" :style="{ '--i': n - 1, '--n': Math.min(count, 5) }" />
      </div>

      <div class="counter" role="group" aria-label="Numero di domande">
        <button type="button" class="icon-btn counter-btn" :disabled="count <= 1" aria-label="Una domanda in meno" @click="count--">−</button>
        <output class="counter-value" aria-live="polite">{{ count }} {{ count === 1 ? 'domanda' : 'domande' }}</output>
        <button type="button" class="icon-btn counter-btn" :disabled="count >= maxCount" aria-label="Una domanda in più" @click="count++">+</button>
      </div>

      <label v-if="voice.supported" class="prof-check">
        <input v-model="professor" type="checkbox">
        <span>Il professore ti legge la domanda ad alta voce</span>
      </label>

      <button type="button" class="btn btn-primary btn-big btn-block" :disabled="!pool.length" @click="start">
        <Icon name="voice" />
        Pesca {{ count }} {{ count === 1 ? 'carta' : 'carte' }}
      </button>
    </section>

    <template v-else-if="phase === 'run' && current">
      <section class="study-card">
        <Transition name="next" mode="out-in">
          <FlashCard
            :key="current.id"
            :card="current"
            :flipped="revealed"
            :label="deck.title"
            :number="numberOf(current)"
            :seen="store.progressOf(deckId, current.id)?.last ?? null"
            :color="deck.color"
            :tag-index="tagIndexOf(current)"
            :notes="false"
            :mark="mark"
            :sources="deck.sources"
            @flip="reveal"
            @read="onRead"
          />
        </Transition>
      </section>
      <footer class="study-actions">
        <template v-if="!revealed">
          <div class="answer-row">
            <button
              v-if="canRecord"
              type="button"
              class="btn rec-btn"
              :class="{ on: recording }"
              :aria-pressed="recording"
              @click="toggleRec"
            >
              <span class="rec-dot" aria-hidden="true" />
              <template v-if="recording">Ferma {{ formatClock(recSeconds) }}</template>
              <template v-else>{{ takes[current.id] ? 'Registra di nuovo' : 'Registra la risposta' }}</template>
            </button>
            <button
              v-if="withVoice"
              type="button"
              class="icon-btn repeat-btn"
              :class="{ on: voice.speaking.value }"
              aria-label="Fai ripetere la domanda al professore"
              title="Ripeti la domanda"
              @click="repeatQuestion"
            >
              <Icon name="speaker" />
            </button>
            <p class="clock" aria-live="off">
              <template v-if="voice.speaking.value">Ascolta la domanda…</template>
              <template v-else>Stai rispondendo da {{ clock }}</template>
            </p>
          </div>
          <button type="button" class="btn btn-primary btn-big btn-block" aria-keyshortcuts="Space Enter" @click="reveal">
            Gira la carta<kbd class="key" aria-hidden="true">Spazio</kbd>
          </button>
        </template>
        <button v-if="revealed && takes[current.id]" type="button" class="btn btn-block take-btn" @click="play(current.id)">
          <Icon :name="playing === current.id ? 'pause' : 'play'" />
          {{ playing === current.id ? 'Pausa' : 'Riascoltati' }}
          <span class="take-len">{{ formatClock(takes[current.id]!.seconds) }}</span>
        </button>
        <div v-if="revealed" class="verdicts" role="group" aria-label="Com'è andata?">
          <button
            v-for="v in VERDICTS"
            :key="v.value"
            type="button"
            class="grade"
            :class="{ chosen: mark === v.value }"
            :data-grade="v.value"
            :aria-keyshortcuts="String(v.value)"
            @click="judge(v.value, $event.currentTarget)"
          >
            <kbd class="key" aria-hidden="true">{{ v.value }}</kbd>
            <span class="grade-label">{{ v.label }}</span>
          </button>
        </div>
      </footer>
    </template>

    <section v-else-if="phase === 'done'" class="exam-page">
      <div class="end-head">
        <h1 class="page-title">{{ known }} su {{ results.length }}</h1>
        <span v-if="results.length && known === results.length" class="end-sticker"><GradeMark :grade="4" /></span>
      </div>
      <p class="lead">
        <template v-if="known === results.length">Tutte sapute. Prova un'altra estrazione.</template>
        <template v-else>Quelle che non sapevi sono finite tra le difficili.</template>
      </p>
      <ol class="results">
        <li v-for="r in results" :key="r.card.id" class="result paper">
          <span class="result-num">No. {{ numberOf(r.card) }}</span>
          <span class="result-q">{{ plainText(r.card.front) }}</span>
          <span class="result-foot">
            <button
              v-if="takes[r.card.id]"
              type="button"
              class="take-mini"
              :aria-label="`Riascolta la risposta alla domanda ${numberOf(r.card)}`"
              @click="play(r.card.id)"
            >
              <Icon :name="playing === r.card.id ? 'pause' : 'play'" />
              {{ formatClock(takes[r.card.id]!.seconds) }}
            </button>
            <span class="stamp" :data-verdict="r.verdict">{{ STAMP[r.verdict] }}</span>
          </span>
        </li>
      </ol>
      <div class="end-actions">
        <button type="button" class="btn btn-primary btn-block" @click="start">Pesca di nuovo</button>
        <NuxtLink
          v-if="toReview.length"
          class="btn btn-block"
          :to="{ path: `/deck/${deckId}/study`, query: { mode: 'retry', ids: toReview.join(','), ...(tag ? { tag } : {}) } }"
        >
          Ripassa quelle che non sapevi
        </NuxtLink>
        <NuxtLink class="btn btn-block" :to="backTo">Torna allo schedario</NuxtLink>
      </div>
    </section>
    <audio ref="audio" preload="none" @ended="playing = null" @pause="playing = null" />
    <SourceSheet v-if="deck" :deck-id="deck.id" :sources="deck.sources ?? []" :target="readTarget" @close="readTarget = null" />
  </main>
</template>

<style scoped>
.exam-page { padding: 16px 0 calc(var(--safe-bottom) + 32px); overflow-y: auto; }

/* le carte coperte, pronte da pescare */
.deal {
  position: relative;
  height: 150px;
  margin: 26px 0 8px;
}
.deal-card {
  position: absolute;
  top: 10px;
  left: 50%;
  width: 104px;
  height: 128px;
  margin-left: -52px;
  border-radius: 6px;
  /* il dorso delle schede: puntini fitti del colore del mazzo */
  background:
    radial-gradient(circle, var(--deck) 0 1.6px, transparent 2px) 0 0 / 9px 9px,
    var(--paper);
  border: 6px solid var(--paper);
  box-shadow: var(--lift-1);
  transform: translateX(calc((var(--i) - (var(--n) - 1) / 2) * 44px)) rotate(calc((var(--i) - (var(--n) - 1) / 2) * 7deg));
  transform-origin: 50% 140%;
  transition: transform 0.3s ease;
}

.counter {
  display: grid;
  grid-template-columns: 52px 1fr 52px;
  align-items: center;
  margin: 12px 0 18px;
  padding: 6px;
  border-radius: 12px;
  background: var(--paper);
  color: var(--ink);
  box-shadow: var(--lift-1);
}
.counter-btn { width: 52px; height: 48px; font-size: 1.5rem; font-weight: 700; color: var(--ink); }
.counter-value { text-align: center; font-weight: 700; font-size: 1.125rem; font-variant-numeric: tabular-nums; }

.study-bar { margin-bottom: 4px; }
.clock { margin: 0 0 10px; text-align: center; color: var(--desk-ink-soft); font-variant-numeric: tabular-nums; }
.answer-row { display: flex; align-items: center; justify-content: center; gap: 12px; flex-wrap: wrap; margin-bottom: 10px; }
.answer-row .clock { margin: 0; }
.answer-row:has(.rec-btn) .clock { flex: 1; text-align: right; }
/* con il professore la riga ha un tasto in più: il cronometro va sotto, su una riga sua */
.answer-row:has(.repeat-btn) { row-gap: 6px; }
.answer-row:has(.repeat-btn) .clock { flex: 0 0 100%; text-align: center; }
.repeat-btn { flex: none; color: var(--desk-ink); }
.repeat-btn.on { animation: talk 1s ease-in-out infinite; }
@keyframes talk { 50% { opacity: 0.45; } }
@media (prefers-reduced-motion: reduce) { .repeat-btn.on { animation: none; } }
.prof-check {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin: 0 0 18px;
  color: var(--desk-ink);
  cursor: pointer;
}
.prof-check input { width: 20px; height: 20px; accent-color: var(--pen); }

/* il registratore: un tasto con la lucina rossa che lampeggia mentre registra */
.rec-btn { min-height: 44px; padding: 6px 14px; gap: 8px; font-variant-numeric: tabular-nums; }
.rec-dot { width: 11px; height: 11px; border-radius: 50%; background: var(--pen-red); box-shadow: 0 0 0 2px color-mix(in srgb, var(--pen-red) 30%, transparent); }
.rec-btn.on .rec-dot { animation: rec-blink 1s steps(2, start) infinite; }
@keyframes rec-blink { to { opacity: 0.25; } }
.take-btn { margin-bottom: 10px; gap: 8px; }
.take-len { color: var(--ink-faint); font-weight: 600; font-variant-numeric: tabular-nums; }
.result-foot { grid-column: 2; display: flex; align-items: center; justify-content: flex-end; gap: 12px; }
.result-foot .stamp { margin-top: 8px; }
.take-mini {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 36px;
  padding: 4px 10px;
  border: 1px solid var(--paper-edge);
  border-radius: 999px;
  background: var(--paper);
  color: var(--ink-soft);
  font-weight: 650;
  font-size: 0.85rem;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}
.take-mini svg { width: 16px; height: 16px; }
@media (prefers-reduced-motion: reduce) {
  .rec-btn.on .rec-dot { animation: none; }
}
.verdicts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }

.results { list-style: none; margin: 20px 0 0; padding: 0; display: grid; gap: 12px; }
.result {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 2px 12px;
  padding: 14px 16px 16px;
}
.result-num { grid-row: span 2; font-size: 0.85rem; font-weight: 650; color: var(--ink-faint); padding-top: 3px; font-variant-numeric: tabular-nums; }
.result-q { font-family: var(--font-print); line-height: 1.35; }

/* il timbro del voto */
/* timbri tondi come i sigilli giapponesi: doppio anello, inchiostro un po' scarico */
.stamp {
  justify-self: end;
  display: grid;
  place-items: center;
  width: 66px;
  height: 66px;
  margin-top: 4px;
  padding: 6px;
  border: 2.5px solid currentColor;
  border-radius: 50%;
  box-shadow: inset 0 0 0 2.5px var(--paper), inset 0 0 0 4px currentColor;
  font-weight: 800;
  font-size: 0.78rem;
  line-height: 1.05;
  text-align: center;
  transform: rotate(-12deg);
  opacity: 0.9;
}
.stamp[data-verdict='1'] { color: var(--pen-red-text); }
.stamp[data-verdict='2'] { color: var(--ink-soft); }
.stamp[data-verdict='3'] { color: var(--pen); }
</style>
