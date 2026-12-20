<script setup lang="ts">
import type { CardData, Grade } from '~/utils/types'
import { renderInline, renderMarkdown, escapeHtml } from '~/utils/markdown'
import { choiceOptions, clozeOf, keywordsOf, lessonCards, sameWord, sequenceOf, LESSON_SIZE } from '~/utils/exercises'
import type { ChoiceOption, Cloze } from '~/utils/exercises'
import { shuffle } from '~/utils/srs'
import { clearLesson, lessonKey, loadLesson, saveLesson } from '~/utils/lesson'
import type { LessonLevel, SavedLesson } from '~/utils/lesson'

/*
 * Impara a livelli: una lezione di poche carte, ognuna vista tre volte e sempre più difficile.
 * 1. riconosci la risposta tra quattro;
 * 2. completa le parole chiave (o metti in ordine le fasi);
 * 3. ricordala tutta: la flashcard, nella pagina di studio, dove si registrano i progressi.
 * Chi sbaglia rifà l'esercizio alla fine del livello.
 * La lezione si salva a ogni risposta (utils/lesson.ts): chiudendo la pagina si riprende dallo stesso punto.
 */

const route = useRoute()
const router = useRouter()
const store = useMemora()
const cheer = useCheer()
const { show } = useToast()

const deckId = computed(() => String(route.params.id))
const deck = computed(() => store.getDeck(deckId.value))
const tag = computed(() => (typeof route.query.tag === 'string' ? route.query.tag : null))
useHead({ title: 'Impara a livelli – Memora' })

function scopedCards(): CardData[] {
  const cards = deck.value?.cards ?? []
  return tag.value ? cards.filter(c => c.tags?.includes(tag.value!)) : cards
}

type Level = 1 | 2
type Kind = 'choice' | 'cloze' | 'sequence'
interface Item {
  key: number
  card: CardData
  level: Level
  kind: Kind
  retry: boolean
  options?: ChoiceOption[]
  cloze?: Cloze
  /** parole chiave della carta, per completare */
  words?: string[]
  /** l'ordine giusto e le voci mescolate, per mettere in ordine */
  order?: string[]
  pool?: string[]
}

const lesson = ref<CardData[]>([])
const reviewing = ref(false)
const queue = ref<Item[]>([])
const phase = ref<'play' | 'level2' | 'done' | 'empty'>('play')
const passed = reactive<Record<Level, number>>({ 1: 0, 2: 0 })
const firstTry = reactive<Record<Level, number>>({ 1: 0, 2: 0 })
const missed = ref<string[]>([])
const streak = ref(0)
const bestStreak = ref(0)
const started = ref(false)
let seq = 0

// ---------- la lezione salvata sul dispositivo ----------

const key = computed(() => lessonKey(deckId.value, tag.value))
/** carte superate e sbagliate nel livello in corso */
const passedIds = ref<string[]>([])
const wrongIds = ref<string[]>([])
/** quando è cominciato il livello 3: le carte con un voto più recente sono fatte */
const level3Since = ref(0)

function persist(level: LessonLevel) {
  if (!lesson.value.length) return
  const savedAt = level === 3 ? level3Since.value : Date.now()
  saveLesson(key.value, {
    ids: lesson.value.map(c => c.id),
    level,
    passed: [...passedIds.value],
    wrong: [...wrongIds.value],
    missed: [...missed.value],
    firstTry: { 1: firstTry[1], 2: firstTry[2] },
    reviewing: reviewing.value,
    savedAt,
  })
}

/** carte del livello 3 ancora senza voto */
function flashLeft(): CardData[] {
  return lesson.value.filter(c => (store.progressOf(deckId.value, c.id)?.last ?? 0) < level3Since.value)
}

/** riprende la lezione salvata; false se non c'è o è già finita */
function resume(saved: SavedLesson, cards: CardData[]): boolean {
  const byId = new Map(cards.map(c => [c.id, c]))
  const picked = saved.ids.map(id => byId.get(id)).filter((c): c is CardData => !!c)
  if (!picked.length) return false
  lesson.value = picked
  reviewing.value = saved.reviewing
  missed.value = [...saved.missed]
  firstTry[1] = saved.firstTry[1]
  firstTry[2] = saved.firstTry[2]
  if (saved.level === 3) {
    level3Since.value = saved.savedAt
    if (!flashLeft().length) return false
    passed[1] = passed[2] = picked.length
    phase.value = 'done'
    return true
  }
  const level = saved.level
  const done = new Set(saved.passed.filter(id => byId.has(id)))
  passedIds.value = [...done]
  wrongIds.value = saved.wrong.filter(id => byId.has(id))
  passed[1] = level === 2 ? picked.length : done.size
  passed[2] = level === 2 ? done.size : 0
  const todo = picked.filter(c => !done.has(c.id))
  if (!todo.length) {
    finishLevel(level)
    return true
  }
  const again = new Set(wrongIds.value)
  queue.value = (level === 2 ? shuffle(todo) : todo).map(c => makeItem(c, level, again.has(c.id)))
  resetInputs()
  phase.value = 'play'
  show(`Riprendi da dove eri: livello ${level}, ${done.size} su ${picked.length} fatte`)
  return true
}

const current = computed(() => (phase.value === 'play' ? queue.value[0] : undefined))
const total = computed(() => lesson.value.length)

/** mescola finché l'ordine non è diverso da quello giusto: un elenco già in ordine non è un esercizio */
function scramble(items: string[]): string[] {
  let out = shuffle(items)
  for (let i = 0; i < 12 && items.length > 1 && out.every((x, j) => x === items[j]); i++) out = shuffle(items)
  return out
}

function makeItem(card: CardData, level: Level, retry = false): Item {
  const all = deck.value?.cards ?? []
  const base = { key: ++seq, card, level, retry }
  if (level === 2) {
    const order = sequenceOf(card.back)
    if (order) return { ...base, kind: 'sequence', order, pool: scramble(order) }
    const cloze = clozeOf(card, all)
    if (cloze) return { ...base, kind: 'cloze', cloze, words: keywordsOf(card.back) }
  }
  return { ...base, kind: 'choice', options: choiceOptions(card, all) }
}

function start() {
  const cards = scopedCards()
  streak.value = bestStreak.value = 0
  started.value = true
  const saved = loadLesson(key.value)
  if (saved && resume(saved, cards)) return
  clearLesson(key.value)
  passedIds.value = []
  wrongIds.value = []
  level3Since.value = 0
  let picked = lessonCards(cards, id => store.progressOf(deckId.value, id))
  reviewing.value = false
  if (!picked.length && cards.length) {
    // tutte le carte sono già passate dalla flashcard: una lezione di ripasso, a caso
    picked = shuffle(cards).slice(0, LESSON_SIZE)
    reviewing.value = true
  }
  lesson.value = picked
  passed[1] = passed[2] = firstTry[1] = firstTry[2] = 0
  missed.value = []
  if (!picked.length) {
    phase.value = 'empty'
    return
  }
  queue.value = picked.map(c => makeItem(c, 1))
  resetInputs()
  phase.value = 'play'
  persist(1)
}
onMounted(start)

/** fine di un livello: dopo il primo si passa al secondo, dopo il secondo alle flashcard */
function finishLevel(level: Level) {
  passedIds.value = []
  wrongIds.value = []
  queue.value = []
  if (level === 1) {
    passed[1] = total.value
    phase.value = 'level2'
    persist(2)
    return
  }
  passed[2] = total.value
  level3Since.value = Date.now()
  phase.value = 'done'
  persist(3)
}

function startLevel2() {
  queue.value = shuffle(lesson.value).map(c => makeItem(c, 2))
  resetInputs()
  phase.value = 'play'
}

// ---------- risposte ----------

/** null finché non si risponde, poi giusta o sbagliata */
const answered = ref<boolean | null>(null)
const chosen = ref<number | null>(null)
/** completa: per ogni spazio, l'indice della parola scelta nel banco */
const slots = ref<(number | null)[]>([])
const target = ref<number | null>(null)
/** metti in ordine: gli indici delle voci, nell'ordine in cui sono state toccate */
const placed = ref<number[]>([])
const continueBtn = ref<HTMLButtonElement | null>(null)
const cardEl = ref<HTMLElement | null>(null)

function resetInputs() {
  answered.value = null
  chosen.value = null
  placed.value = []
  const item = queue.value[0]
  slots.value = item?.cloze ? item.cloze.hidden.map(() => null) : []
  // il primo spazio vuoto è già pronto: si vede dove andrà la parola
  target.value = item?.cloze ? 0 : null
}

// lo spazio da riempire resta in vista anche quando la risposta è lunga
watch(target, (j) => {
  if (j === null) return
  nextTick(() => cardEl.value?.querySelector('.slot[data-state="target"]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
})

const MILESTONES = new Set([5, 10, 15, 20, 30, 40, 50, 75, 100])
const PRAISE = ['Giusto!', 'Esatto!', 'Proprio così!', 'Perfetto!']

function settle(ok: boolean, from?: Element | null) {
  const item = current.value
  if (!item || answered.value !== null) return
  answered.value = ok
  const g: Grade = ok ? 3 : 1
  cheer.answer(g, from ?? null)
  if (ok) {
    passed[item.level]++
    if (!passedIds.value.includes(item.card.id)) passedIds.value.push(item.card.id)
    if (!item.retry) firstTry[item.level]++
    streak.value++
    bestStreak.value = Math.max(bestStreak.value, streak.value)
    if (MILESTONES.has(streak.value)) {
      cheer.milestone()
      show(`${streak.value} giuste di fila!`)
    }
  }
  else {
    streak.value = 0
    if (!missed.value.includes(item.card.id)) missed.value.push(item.card.id)
    if (!wrongIds.value.includes(item.card.id)) wrongIds.value.push(item.card.id)
  }
  persist(item.level)
  // il tasto Continua prende il fuoco: Invio va avanti, e chi usa un lettore di schermo sente il verdetto
  nextTick(() => continueBtn.value?.focus({ preventScroll: true }))
}

function choose(i: number, from?: EventTarget | null) {
  const item = current.value
  if (!item?.options || answered.value !== null) return
  const option = item.options[i]
  if (!option) return
  chosen.value = i
  settle(option.correct, from instanceof Element ? from : null)
  // su uno schermo piccolo la risposta completa spinge giù le opzioni: si riparte da quelle rimaste
  if (!option.correct) {
    nextTick(() => {
      const card = cardEl.value
      if (card && card.scrollHeight > card.clientHeight) card.querySelector('.choices')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    })
  }
}

/** completa: una parola del banco va nello spazio scelto, o nel primo vuoto */
function pickWord(b: number) {
  const item = current.value
  if (!item?.cloze || answered.value !== null) return
  const at = slots.value.indexOf(b)
  if (at >= 0) {
    // già usata: la tolgo
    slots.value[at] = null
    target.value = at
    return
  }
  let j = target.value !== null && slots.value[target.value] === null ? target.value : slots.value.indexOf(null)
  if (j < 0) j = slots.value.length - 1
  slots.value[j] = b
  const nextEmpty = slots.value.indexOf(null)
  target.value = nextEmpty >= 0 ? nextEmpty : null
}

function tapSlot(j: number) {
  if (answered.value !== null || j < 0 || j >= slots.value.length) return
  if (slots.value[j] !== null) slots.value[j] = null
  target.value = j
}

function onClozeClick(e: MouseEvent) {
  const el = (e.target as Element | null)?.closest('[data-slot]')
  if (el) tapSlot(Number(el.getAttribute('data-slot')))
}

/** gli spazi sono "pulsanti" in linea: Invio e spazio li toccano come un clic */
function onClozeKey(e: KeyboardEvent) {
  if (e.key !== 'Enter' && e.key !== ' ') return
  const el = (e.target as Element | null)?.closest('[data-slot]')
  if (!el) return
  e.preventDefault()
  e.stopPropagation()
  tapSlot(Number(el.getAttribute('data-slot')))
}

/** metti in ordine: la voce toccata va in fondo all'elenco; toccata nell'elenco, torna tra quelle da sistemare */
function pickStep(p: number) {
  if (!current.value?.pool || answered.value !== null) return
  const at = placed.value.indexOf(p)
  if (at >= 0) placed.value.splice(at, 1)
  else placed.value.push(p)
}

function undo() {
  const item = current.value
  if (!item || answered.value !== null) return
  if (item.kind === 'sequence') placed.value.pop()
  else if (item.kind === 'cloze') {
    for (let j = slots.value.length - 1; j >= 0; j--) {
      if (slots.value[j] !== null) {
        slots.value[j] = null
        target.value = j
        break
      }
    }
  }
}

const complete = computed(() => {
  const item = current.value
  if (!item) return false
  if (item.kind === 'cloze') return slots.value.length > 0 && slots.value.every(s => s !== null)
  if (item.kind === 'sequence') return placed.value.length === (item.order?.length ?? 0)
  return false
})

function check(from?: EventTarget | null) {
  const item = current.value
  if (!item || answered.value !== null || !complete.value) return
  const el = from instanceof Element ? from : null
  if (item.cloze && item.words) {
    const { hidden, bank } = item.cloze
    settle(hidden.every((w, j) => sameWord(bank[slots.value[j]!] ?? '', item.words![w] ?? '')), el)
  }
  else if (item.order && item.pool) {
    settle(placed.value.every((p, i) => sameWord(item.pool![p] ?? '', item.order![i] ?? '')), el)
  }
}

function next() {
  const item = current.value
  if (!item || answered.value === null) return
  const rest = queue.value.slice(1)
  if (!answered.value) rest.push(makeItem(item.card, item.level, true))
  queue.value = rest
  resetInputs()
  if (rest.length) return
  finishLevel(item.level)
  if (item.level === 2) cheer.finish((firstTry[1] + firstTry[2]) / Math.max(1, total.value * 2))
}

// ---------- quello che si vede ----------

const levelNow = computed<1 | 2 | 3>(() => (phase.value === 'done' ? 3 : phase.value === 'level2' ? 2 : (current.value?.level ?? 1)))
const levelLabel = computed(() => {
  if (phase.value === 'level2') return 'Livello 1 superato'
  if (phase.value === 'done') return 'Livello 3: ricorda'
  if (!current.value) return ''
  return current.value.level === 1 ? 'Livello 1: riconosci' : 'Livello 2: completa'
})
function fill(level: 1 | 2 | 3): number {
  if (!total.value || level === 3) return 0
  if (level === 1 && phase.value !== 'play') return 100
  if (level === 1 && current.value?.level === 2) return 100
  return Math.min(100, (passed[level] / total.value) * 100)
}
const percent = computed(() => Math.round((fill(1) + fill(2)) / 3))

const hint = computed(() => {
  const item = current.value
  if (!item) return ''
  const again = item.retry ? 'Di nuovo. ' : ''
  if (item.kind === 'choice') return `${again}Qual è la risposta giusta?`
  if (item.kind === 'sequence') return `${again}Metti in ordine: tocca le voci dalla prima all'ultima.`
  const n = item.cloze?.hidden.length ?? 0
  return `${again}Completa ${n === 1 ? 'la parola chiave che manca' : `le ${n} parole chiave che mancano`}.`
})

function choiceState(i: number): string {
  const item = current.value
  if (!item?.options || answered.value === null) return 'idle'
  const o = item.options[i]
  if (o?.correct) return i === chosen.value ? 'right' : 'missed'
  return i === chosen.value ? 'wrong' : 'off'
}
function choiceMark(i: number): Grade | null {
  const s = choiceState(i)
  return s === 'right' || s === 'missed' ? 3 : s === 'wrong' ? 1 : null
}

/** la risposta con gli spazi da completare al posto delle parole chiave nascoste */
const clozeHtml = computed(() => {
  const item = current.value
  if (!item?.cloze || !item.words) return ''
  const { hidden, bank } = item.cloze
  let k = 0
  return renderMarkdown(item.card.back).replace(/<mark>([\s\S]*?)<\/mark>/g, (whole) => {
    const w = k++
    const j = hidden.indexOf(w)
    if (j < 0) return whole
    const b = slots.value[j]
    const word = b === null || b === undefined ? '' : (bank[b] ?? '')
    const right = item.words![w] ?? ''
    if (answered.value !== null) {
      const ok = sameWord(word, right)
      return ok
        ? `<span class="slot" data-state="ok">${escapeHtml(right)}</span>`
        : `<span class="slot" data-state="ko"><s>${escapeHtml(word)}</s> ${escapeHtml(right)}</span>`
    }
    const state = word ? 'full' : target.value === j ? 'target' : 'empty'
    const label = word ? `Spazio ${j + 1}: ${escapeHtml(word)}. Tocca per toglierla` : `Spazio ${j + 1}, vuoto`
    // in linea come il testo: va a capo con la frase e non allarga la riga, così resta sulla griglia
    return `<span role="button" tabindex="0" class="slot" data-slot="${j}" data-state="${state}" aria-label="${label}">${escapeHtml(word) || '&nbsp;'}</span>`
  })
})

const praise = computed(() => PRAISE[(current.value?.key ?? 0) % PRAISE.length])

// le flashcard della lezione ancora senza voto (tutte, appena finito il livello 2)
const flashLink = computed(() => ({
  path: `/deck/${deckId.value}/study`,
  query: { mode: 'retry', ids: flashLeft().map(c => c.id).join(','), from: 'learn', ...(tag.value ? { tag: tag.value } : {}) },
}))
const flashCount = computed(() => flashLeft().length)
const backTo = computed(() => ({ path: `/deck/${deckId.value}`, query: tag.value ? { tag: tag.value } : {} }))
const perfect = computed(() => total.value > 0 && firstTry[1] === total.value && firstTry[2] === total.value)

// ---------- tastiera ----------

function onKey(e: KeyboardEvent) {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const t = e.target as HTMLElement | null
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
  // Invio e spazio su un tasto con il fuoco li gestisce già il browser
  const onButton = !!t?.closest('button, a, [role="button"]')
  if (e.key === 'Enter' || (e.key === ' ' && !onButton)) {
    if (onButton && e.key === 'Enter') return
    e.preventDefault()
    if (phase.value === 'level2') startLevel2()
    else if (phase.value === 'done') router.push(flashLink.value)
    else if (answered.value !== null) next()
    else if (complete.value) check(document.querySelector('.learn-check'))
    return
  }
  const item = current.value
  if (!item || answered.value !== null) return
  if (e.key === 'Backspace') {
    e.preventDefault()
    undo()
    return
  }
  const n = Number(e.key)
  if (!Number.isInteger(n) || n < 1 || n > 9) return
  e.preventDefault()
  if (item.kind === 'choice') choose(n - 1, document.querySelector(`.choice[data-index="${n - 1}"]`))
  else if (item.kind === 'cloze' && n <= (item.cloze?.bank.length ?? 0)) pickWord(n - 1)
  else if (item.kind === 'sequence' && n <= (item.pool?.length ?? 0)) pickStep(n - 1)
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <main class="study learn">
    <header class="study-bar">
      <NuxtLink :to="backTo" class="icon-btn" aria-label="Chiudi la lezione">
        <Icon name="close" />
      </NuxtLink>
      <div class="study-title">
        <span class="study-mode">Impara a livelli<template v-if="tag">: {{ tag }}</template></span>
        <span v-if="levelLabel" class="study-count">{{ levelLabel }}</span>
      </div>
      <span aria-hidden="true" />
    </header>

    <div
      v-if="total"
      class="levels"
      role="progressbar"
      aria-label="Avanzamento della lezione"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="percent"
    >
      <span v-for="l in ([1, 2, 3] as const)" :key="l" class="level-seg" :data-current="l === levelNow || undefined">
        <span class="level-fill" :style="{ width: `${fill(l)}%` }" />
        <span class="level-num">{{ l }}</span>
      </span>
    </div>

    <p v-if="reviewing && phase === 'play' && current?.level === 1 && passed[1] === 0 && answered === null" class="learn-note">
      Hai già portato tutte le carte fino alla flashcard: questa è una lezione di ripasso con {{ total }} carte a caso.
    </p>

    <template v-if="!deck">
      <section class="study-end">
        <h1 class="page-title">Mazzo non trovato</h1>
        <p><NuxtLink to="/" class="btn btn-primary">Vai alla scrivania</NuxtLink></p>
      </section>
    </template>

    <template v-else-if="current">
      <section class="learn-stage">
        <Transition name="next" mode="out-in">
          <article :key="current.key" ref="cardEl" class="learn-card paper dotted" :data-kind="current.kind">
            <MdText class="learn-q on-grid" :text="current.card.front" />
            <p class="learn-hint">{{ hint }}</p>

            <!-- livello 1: scelta multipla -->
            <GridSnap v-if="current.kind === 'choice'" class="choices-snap">
              <ol class="choices">
                <li v-for="(o, i) in current.options" v-show="answered === null || choiceState(i) !== 'off'" :key="o.text">
                  <button
                    type="button"
                    class="choice"
                    :data-index="i"
                    :data-state="choiceState(i)"
                    :disabled="answered !== null"
                    :aria-keyshortcuts="String(i + 1)"
                    @click="choose(i, $event.currentTarget)"
                  >
                    <span class="choice-num" aria-hidden="true">
                      {{ i + 1 }}
                      <GradeMark v-if="choiceMark(i)" :grade="choiceMark(i)!" class="choice-mark" />
                    </span>
                    <span class="choice-text" v-html="renderInline(o.text)" />
                    <span v-if="choiceState(i) === 'wrong'" class="sr-only">(la tua risposta, sbagliata)</span>
                    <span v-else-if="choiceState(i) === 'right'" class="sr-only">(giusta)</span>
                    <span v-else-if="choiceState(i) === 'missed'" class="sr-only">(questa era quella giusta)</span>
                  </button>
                </li>
              </ol>
            </GridSnap>
            <div v-if="current.kind === 'choice' && answered !== null" class="choice-answer">
              <p class="answer-label">La risposta completa</p>
              <MdText class="answer-md on-grid" :text="current.card.back" />
            </div>

            <!-- livello 2: completa le parole -->
            <!-- eslint-disable-next-line vue/no-v-html -->
            <div
              v-if="current.kind === 'cloze'"
              class="md cloze on-grid"
              :data-done="answered !== null || undefined"
              @click="onClozeClick"
              @keydown="onClozeKey"
              v-html="clozeHtml"
            />

            <!-- livello 2: metti in ordine -->
            <GridSnap v-if="current.kind === 'sequence'" class="steps-snap">
              <ol class="steps">
                <li
                  v-for="(_, i) in current.order"
                  :key="i"
                  class="step"
                  :data-state="answered === null ? (placed[i] !== undefined ? 'full' : 'empty') : (sameWord(current.pool![placed[i]!] ?? '', current.order![i]!) ? 'ok' : 'ko')"
                >
                  <button
                    v-if="answered === null && placed[i] !== undefined"
                    type="button"
                    class="step-box"
                    :aria-label="`${i + 1}: ${current.pool![placed[i]!]}. Tocca per toglierla`"
                    @click="pickStep(placed[i]!)"
                  >
                    <span class="step-num" aria-hidden="true">{{ i + 1 }}</span>
                    <span class="step-text">{{ current.pool![placed[i]!] }}</span>
                  </button>
                  <span v-else-if="answered === null" class="step-box step-empty">
                    <span class="step-num" aria-hidden="true">{{ i + 1 }}</span>
                  </span>
                  <span v-else class="step-box">
                    <span class="step-num" aria-hidden="true">{{ i + 1 }}</span>
                    <span class="step-text">
                      <template v-if="sameWord(current.pool![placed[i]!] ?? '', current.order![i]!)">{{ current.order![i] }}</template>
                      <template v-else><s>{{ current.pool![placed[i]!] }}</s> {{ current.order![i] }}</template>
                    </span>
                  </span>
                </li>
              </ol>
            </GridSnap>
          </article>
        </Transition>
      </section>

      <footer class="study-actions learn-actions">
        <section v-if="answered !== null" class="verdict" :data-ok="answered" aria-live="polite">
          <div class="verdict-head">
            <GradeMark :grade="answered ? 3 : 1" class="verdict-mark" />
            <h2 class="verdict-title">{{ answered ? praise : 'Non proprio' }}</h2>
          </div>
          <p v-if="!answered" class="verdict-sub">
            <template v-if="current.kind === 'choice'">La giusta è quella cerchiata. Leggi la risposta completa: la ritrovi tra poco.</template>
            <template v-else>Quelle giuste sono scritte accanto. La rifai tra poco.</template>
          </p>
          <button ref="continueBtn" type="button" class="btn btn-primary btn-big btn-block" @click="next">
            Continua <kbd class="key" aria-hidden="true">Invio</kbd>
          </button>
        </section>

        <template v-else-if="current.kind === 'cloze' && current.cloze">
          <ul class="bank" aria-label="Parole da inserire">
            <li v-for="(w, b) in current.cloze.bank" v-show="!slots.includes(b)" :key="`${b}-${w}`">
              <button
                type="button"
                class="chip"
                @click="pickWord(b)"
              >
                {{ w }}<kbd v-if="b < 9" class="key" aria-hidden="true">{{ b + 1 }}</kbd>
              </button>
            </li>
          </ul>
          <button type="button" class="btn btn-primary btn-big btn-block learn-check" :disabled="!complete" @click="check($event.currentTarget)">
            Controlla <kbd class="key" aria-hidden="true">Invio</kbd>
          </button>
        </template>

        <template v-else-if="current.kind === 'sequence' && current.pool">
          <ul class="bank" aria-label="Voci da mettere in ordine">
            <li v-for="(w, p) in current.pool" v-show="!placed.includes(p)" :key="`${p}-${w}`">
              <button
                type="button"
                class="chip"
                @click="pickStep(p)"
              >
                {{ w }}<kbd v-if="p < 9" class="key" aria-hidden="true">{{ p + 1 }}</kbd>
              </button>
            </li>
          </ul>
          <p v-if="complete" class="bank-done">Per cambiare l'ordine tocca una voce nell'elenco.</p>
          <button type="button" class="btn btn-primary btn-big btn-block learn-check" :disabled="!complete" @click="check($event.currentTarget)">
            Controlla <kbd class="key" aria-hidden="true">Invio</kbd>
          </button>
        </template>

        <p v-else class="learn-tip">Tocca la risposta che ti sembra giusta<span class="key-hint"> o premi 1, 2, 3, 4</span>.</p>
      </footer>
    </template>

    <template v-else-if="phase === 'level2'">
      <section class="learn-stage">
        <article class="learn-card paper dotted level-card">
          <h1 class="level-title">Ora completa le parole</h1>
          <p class="level-text">
            Le stesse {{ total }} carte, un gradino più su: inserisci le parole chiave che mancano nella risposta,
            o metti in ordine le fasi quando la risposta è una sequenza.
          </p>
          <p class="level-score">Livello 1: {{ firstTry[1] }} su {{ total }} al primo colpo.</p>
        </article>
      </section>
      <footer class="study-actions learn-actions">
        <button type="button" class="btn btn-primary btn-big btn-block" @click="startLevel2">
          Inizia il livello 2 <kbd class="key" aria-hidden="true">Invio</kbd>
        </button>
      </footer>
    </template>

    <template v-else-if="phase === 'done'">
      <section class="learn-stage">
        <article class="learn-card paper dotted level-card">
          <span v-if="perfect" class="end-sticker level-sticker"><GradeMark :grade="4" /></span>
          <h1 class="level-title">Ora ricordala tutta</h1>
          <p v-if="flashCount < total" class="level-text">
            Livello 3: mancano {{ flashCount }} flashcard della lezione.
            Prova a dire la risposta completa ad alta voce, poi gira la carta e segna come è andata.
          </p>
          <p v-else class="level-text">
            Livello 3: le stesse {{ total }} carte come flashcard. Prova a dire la risposta completa ad alta voce,
            poi gira la carta e segna come è andata. È qui che le carte entrano nello schedario.
          </p>
          <p class="level-score">
            Al primo colpo: {{ firstTry[1] }} su {{ total }} nel livello 1, {{ firstTry[2] }} su {{ total }} nel livello 2.
            <template v-if="bestStreak >= 3">La serie più lunga: {{ bestStreak }} giuste di fila.</template>
          </p>
        </article>
      </section>
      <footer class="study-actions learn-actions end-actions">
        <NuxtLink class="btn btn-primary btn-big btn-block" :to="flashLink">
          Vai alle flashcard <kbd class="key" aria-hidden="true">Invio</kbd>
        </NuxtLink>
        <NuxtLink class="btn btn-block" :to="backTo">Torna al mazzo</NuxtLink>
      </footer>
    </template>

    <section v-else-if="started" class="study-end">
      <h1 class="page-title">Niente da imparare qui</h1>
      <p class="lead">Il mazzo è vuoto. Aggiungi qualche carta e torna qui.</p>
      <div class="end-actions">
        <NuxtLink class="btn btn-primary btn-block" :to="backTo">Torna al mazzo</NuxtLink>
      </div>
    </section>

  </main>
</template>

<style scoped>
.study-bar { grid-template-columns: 44px 1fr 44px; }

/* tre segmenti, uno per livello: si riempiono con l'evidenziatore verde */
.levels {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  margin: 2px 0 0;
}
.level-seg {
  position: relative;
  height: 14px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--paper) 92%, transparent);
  box-shadow: inset 0 1px 2px rgba(74, 48, 22, 0.22);
  overflow: hidden;
}
.level-fill {
  position: absolute;
  inset: 0 auto 0 0;
  background: var(--mild-green);
  transition: width 0.35s cubic-bezier(0.2, 0.7, 0.3, 1);
}
.level-num {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 0.66rem;
  font-weight: 800;
  line-height: 1;
  color: var(--ink-soft);
}
.level-seg[data-current] { box-shadow: inset 0 1px 2px rgba(74, 48, 22, 0.22), 0 0 0 1.5px var(--ink-soft); }
.level-seg[data-current] .level-num { color: var(--ink); }

.learn-stage {
  flex: 1;
  min-height: 0;
  padding: 16px 0 6px;
  display: flex;
  flex-direction: column;
}
/*
 * Il foglio a puntini come le flashcard: righe alte una casella che cominciano a 14 px dall'alto,
 * puntini a 16, 44, 72… px. Ogni fila cade 2 px sotto il bordo di una riga, tra le gambe e le teste delle lettere.
 * Le cose appoggiate sul foglio (risposte da scegliere, caselle da ordinare) occupano righe intere: GridSnap.
 */
.learn-card {
  --pad-x: 20px;
  --dot-x: calc(var(--pad-x) - var(--grid) / 2);
  --dot-y: calc(16px - var(--grid) / 2);
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 14px 16px var(--grid) var(--pad-x);
  border-radius: 6px;
  box-shadow: var(--lift-1);
}
.learn-q {
  font-family: var(--font-print);
  font-weight: 650;
  font-size: 1.16rem;
}
.learn-q :deep(p) { margin: 0; }
.learn-q :deep(mark) { background: none; padding: 0; margin: 0; }
.learn-hint {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 600;
  line-height: var(--grid);
  color: var(--ink-soft);
}
.choices-snap, .steps-snap { padding-top: 8px; }

/* ---- scelta multipla: risposte numerate come in un compito ---- */
.choices { list-style: none; margin: 0; padding: 0; display: grid; gap: 9px; }
.choice {
  display: grid;
  grid-template-columns: 34px 1fr;
  align-items: start;
  gap: 10px;
  width: 100%;
  min-height: 56px;
  padding: 10px 12px 10px 10px;
  border: 1px solid color-mix(in srgb, var(--paper-edge) 60%, #9a9384);
  border-radius: 8px;
  /* un foglietto un po' più chiaro della carta, come i campi da compilare */
  background: color-mix(in srgb, var(--paper) 70%, #fff);
  color: var(--ink);
  font: inherit;
  font-size: 0.98rem;
  line-height: 1.38;
  text-align: left;
  box-shadow: 0 2px 0 color-mix(in srgb, var(--paper-edge) 70%, #8f8878);
  cursor: pointer;
  transition: background-color 0.15s, transform 0.08s;
}
.choice:active:not(:disabled) { transform: translateY(2px); box-shadow: none; }
.choice:disabled { cursor: default; }
.choice-num {
  position: relative;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 1.5px solid var(--ink-faint);
  border-radius: 50%;
  font-family: var(--font-print);
  font-weight: 700;
  font-size: 0.95rem;
  color: var(--ink-soft);
}
.choice-mark {
  --mark-width: 9;
  position: absolute;
  left: 50%;
  top: 50%;
  width: 46px;
  height: 46px;
  transform: translate(-50%, -50%);
}
.choice-text :deep(code) {
  font-family: var(--font-code);
  font-size: 0.86em;
  padding: 0.06em 0.3em;
  border-radius: 4px;
  background: color-mix(in srgb, var(--paper-edge) 55%, transparent);
}
.choice[data-state='right'],
.choice[data-state='missed'] {
  background: color-mix(in srgb, var(--mild-green) 34%, var(--paper));
  border-color: color-mix(in srgb, var(--mild-green) 70%, #5b7d52);
}
.choice[data-state='wrong'] {
  background: color-mix(in srgb, var(--mild-pink) 34%, var(--paper));
  border-color: color-mix(in srgb, var(--mild-pink) 70%, #8c4a5a);
  animation: nudge 0.32s ease-in-out;
}
@keyframes nudge {
  20%, 60% { transform: translateX(-5px); }
  40%, 80% { transform: translateX(5px); }
}

/* la risposta completa comincia dopo una riga vuota; la riga tratteggiata sta a metà di quella riga, lontana dai puntini */
.choice-answer { position: relative; margin-top: var(--grid); }
.choice-answer::before {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: calc(var(--grid) / -2);
  border-top: 1.5px dashed color-mix(in srgb, var(--ink-faint) 55%, transparent);
}
.answer-label { margin: 0; font-size: 0.85rem; font-weight: 700; line-height: var(--grid); color: var(--ink-soft); }
.answer-md { font-size: 1rem; }

/* ---- completa: spazi da riempire, scritti in linea con il testo ---- */
.cloze { margin-top: var(--grid); font-size: 1rem; }
/* in linea: vanno a capo con la frase e non allargano la riga. Il fondo copre la riga intera
   (4 px sopra e sotto le lettere) ma non arriva ai puntini della riga dopo */
.cloze :deep(.slot) {
  padding: 4px 6px;
  margin: 0 1px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--mild-blue) 16%, var(--paper));
  box-shadow: inset 0 -2px 0 var(--ink-faint);
  color: var(--ink);
  font-weight: 700;
  cursor: pointer;
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
}
.cloze :deep(.slot[data-state='empty']),
.cloze :deep(.slot[data-state='target']) { padding-left: 2.4em; padding-right: 2.4em; }
.cloze :deep(.slot[data-state='target']) {
  background: color-mix(in srgb, var(--mild-blue) 34%, var(--paper));
  box-shadow: inset 0 -2px 0 var(--pen);
}
.cloze :deep(.slot[data-state='full']) { background: color-mix(in srgb, var(--mild-blue) 42%, var(--paper)); box-shadow: inset 0 -2px 0 var(--pen); }
.cloze :deep(.slot[data-state='ok']) { background: color-mix(in srgb, var(--mild-green) 60%, var(--paper)); box-shadow: inset 0 -2px 0 #5b7d52; cursor: default; }
.cloze :deep(.slot[data-state='ko']) { background: color-mix(in srgb, var(--mild-green) 45%, var(--paper)); box-shadow: inset 0 -2px 0 var(--pen-red); cursor: default; }
.cloze :deep(.slot s) { color: var(--pen-red-text); font-weight: 600; text-decoration-thickness: 2px; }
.cloze :deep(.slot:focus-visible) { outline: 2px solid var(--pen); outline-offset: 1px; }

/* ---- metti in ordine: caselle numerate appoggiate sul foglio ---- */
.steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.step-box {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 48px;
  padding: 8px 12px 8px 10px;
  border: 1px solid color-mix(in srgb, var(--paper-edge) 60%, #9a9384);
  border-radius: 8px;
  background: color-mix(in srgb, var(--mild-blue) 30%, var(--paper));
  color: var(--ink);
  font: inherit;
  font-weight: 650;
  line-height: 1.3;
  text-align: left;
}
button.step-box { cursor: pointer; }
.step-num {
  flex: none;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border: 1.5px solid var(--ink-faint);
  border-radius: 50%;
  font-family: var(--font-print);
  font-weight: 700;
  font-size: 0.9rem;
  color: var(--ink-soft);
}
.step-empty { background: var(--paper); border: 1.5px dashed color-mix(in srgb, var(--ink-faint) 70%, transparent); }
.step[data-state='ok'] .step-box { background: color-mix(in srgb, var(--mild-green) 40%, var(--paper)); }
.step[data-state='ko'] .step-box { background: color-mix(in srgb, var(--mild-green) 30%, var(--paper)); border-color: var(--pen-red); }
.step s { color: var(--pen-red-text); font-weight: 600; margin-right: 4px; }

/* ---- in basso: parole da scegliere, verdetto ---- */
.learn-actions { display: grid; gap: 12px; }
.bank {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  max-height: 34vh;
  overflow-y: auto;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 8px 13px;
  border: 1px solid color-mix(in srgb, var(--paper-edge) 60%, #9a9384);
  border-radius: 8px;
  background: var(--paper);
  color: var(--ink);
  color-scheme: light;
  font: inherit;
  font-weight: 650;
  box-shadow: 0 2px 0 color-mix(in srgb, var(--paper-edge) 70%, #8f8878);
  cursor: pointer;
}
.chip:active { transform: translateY(2px); box-shadow: none; }
.chip .key { margin-left: 2px; }
.bank-done {
  margin: 0;
  text-align: center;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--desk-ink-soft);
  text-shadow: var(--desk-text-shadow);
}

.verdict {
  --desk-text-shadow: none;
  display: grid;
  gap: 8px;
  padding: 14px 14px 14px;
  border-radius: 8px;
  background: var(--paper);
  /* il verdetto è scritto sulla carta: inchiostro, non il colore del tavolo */
  color: var(--ink);
  color-scheme: light;
  box-shadow: var(--lift-1);
  animation: verdict-in 0.22s cubic-bezier(0.2, 0.7, 0.3, 1) both;
}
@keyframes verdict-in { from { transform: translateY(14px); opacity: 0; } }
.verdict-head { display: flex; align-items: center; gap: 10px; }
.verdict-mark { --mark-width: 8; flex: none; width: 40px; height: 40px; }
.verdict-title {
  margin: 0;
  font-family: var(--font-print);
  font-size: 1.3rem;
  font-weight: 700;
  padding: 0 4px;
  background: linear-gradient(transparent 52%, var(--stroke, var(--mild-green)) 52%, var(--stroke, var(--mild-green)) 94%, transparent 94%);
}
.verdict[data-ok='false'] .verdict-title { --stroke: var(--mild-pink); }
.verdict-sub { margin: 0; font-size: 0.92rem; color: var(--ink-soft); }

.learn-tip { margin: 0; text-align: center; font-size: 0.92rem; font-weight: 600; color: var(--desk-ink-soft); text-shadow: var(--desk-text-shadow); }
.key-hint { display: none; }
@media (hover: hover) and (pointer: fine) { .key-hint { display: inline; } }

/* cartoncini tra un livello e l'altro: una riga vuota in cima, poi titolo, testo e punteggio sulle righe */
.level-card { padding-top: calc(14px + var(--grid)); }
.level-title { margin: 0 0 var(--grid); font-family: var(--font-print); font-size: 1.375rem; font-weight: 700; line-height: var(--grid); }
.level-text { margin: 0 0 var(--grid); line-height: var(--grid); }
.level-score { margin: 0; font-weight: 600; line-height: var(--grid); color: var(--ink-soft); }
.level-sticker { position: absolute; top: 12px; right: 14px; margin: 0; }
.level-sticker ~ .level-title { padding-right: 84px; }
.end-actions { margin-top: 0; }

.learn-note {
  margin: 10px 0 -6px;
  font-size: 0.86rem;
  text-align: center;
  color: var(--desk-ink-soft);
  text-shadow: var(--desk-text-shadow);
}

@media (prefers-reduced-motion: reduce) {
  .choice[data-state='wrong'], .verdict { animation: none; }
  .level-fill { transition: none; }
}
</style>
