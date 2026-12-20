<script setup lang="ts">
import type { CardData, CardEditorPatch, Grade, SourceRef, StudyMode } from '~/utils/types'

const route = useRoute()
const store = useMemora()
const { show } = useToast()
const cheer = useCheer()
const dispense = useDispense()

const deckId = computed(() => String(route.params.id))
const deck = computed(() => store.getDeck(deckId.value))
const mode = computed<StudyMode>(() => {
  const m = route.query.mode
  return m === 'all' || m === 'hard' || m === 'retry' ? m : 'srs'
})
const tag = computed(() => (typeof route.query.tag === 'string' ? route.query.tag : null))

const MODE_TITLE: Record<StudyMode, string> = {
  srs: 'Studio',
  all: 'Ripasso completo',
  hard: 'Solo le difficili',
  retry: 'Ripasso degli errori',
}

// arrivo dalla lezione a livelli: questa è la flashcard, il livello 3
const fromLearn = computed(() => route.query.from === 'learn')
const modeTitle = computed(() => (fromLearn.value ? 'Livello 3: ricorda' : MODE_TITLE[mode.value]))
useHead(() => ({ title: `${modeTitle.value} – Memora` }))

// ---- la pila della sessione ----
const queue = ref<string[]>([])
const total = ref(0)
const done = ref(0)
const flipped = ref(false)
const results = reactive<Record<Grade, number>>({ 1: 0, 2: 0, 3: 0, 4: 0 })
const missed = ref<string[]>([])
const started = ref(false)

function scopedCards(): CardData[] {
  const cards = deck.value?.cards ?? []
  return tag.value ? cards.filter(c => c.tags?.includes(tag.value!)) : cards
}

function buildQueue() {
  const cards = scopedCards()
  const now = Date.now()
  const progress = (c: CardData) => store.progressOf(deckId.value, c.id)
  let ids: string[] = []
  if (mode.value === 'srs') {
    const due = cards
      .filter(c => cardState(progress(c), now) === 'due')
      .sort((a, b) => progress(a)!.due - progress(b)!.due)
    const fresh = cards.filter(c => !progress(c)).slice(0, store.state.settings.newPerSession)
    ids = [...due, ...fresh].map(c => c.id)
  }
  else if (mode.value === 'all') {
    ids = shuffle(cards).map(c => c.id)
  }
  else if (mode.value === 'hard') {
    ids = shuffle(cards.filter(c => store.isHard(progress(c)))).map(c => c.id)
  }
  else {
    const wanted = new Set(String(route.query.ids ?? '').split(',').filter(Boolean))
    ids = shuffle(cards.filter(c => wanted.has(c.id))).map(c => c.id)
  }
  dropMark()
  queue.value = ids
  total.value = ids.length
  done.value = 0
  flipped.value = false
  missed.value = []
  streak.value = 0
  bestStreak.value = 0
  results[1] = results[2] = results[3] = results[4] = 0
  started.value = true
}

onMounted(buildQueue)
onMounted(() => { void dispense.preload(deckId.value) })

// ---- rimando alla dispensa: apre il PDF alla pagina, o chiede di collegarlo ----
const readTarget = ref<SourceRef | null>(null)
function onRead(target: SourceRef) {
  const result = dispense.open(deckId.value, target)
  if (result === 'missing') readTarget.value = target
  else if (result === 'blocked') show('Il browser ha bloccato la nuova scheda: consenti le finestre per questo sito')
}
watch(() => route.fullPath, () => {
  if (route.path.endsWith('/study')) buildQueue()
})

const current = computed(() => {
  const id = queue.value[0]
  return id ? deck.value?.cards.find(c => c.id === id) : undefined
})
const currentNumber = computed(() => (current.value && deck.value ? deck.value.cards.indexOf(current.value) + 1 : undefined))
const currentTagIndex = computed(() => {
  const t = current.value?.tags?.[0]
  return t && deck.value ? deck.value.tags.indexOf(t) : -1
})

// se la carta corrente viene eliminata, la tolgo dalla pila
watch(current, (card) => {
  if (!card && queue.value.length && deck.value) {
    const ids = new Set(deck.value.cards.map(c => c.id))
    queue.value = queue.value.filter(id => ids.has(id))
  }
})

const finished = computed(() => started.value && !queue.value.length)
const reviewed = computed(() => results[1] + results[2] + results[3] + results[4])
const rightShare = computed(() => (reviewed.value ? (results[3] + results[4]) / reviewed.value : 0))
watch(finished, (f) => {
  if (f && reviewed.value) cheer.finish(rightShare.value)
})

// le carte ancora da girare si vedono sotto quella in mano
const pileLayers = computed(() => {
  const rest = queue.value.length - 1
  return rest > 15 ? 3 : rest > 4 ? 2 : rest > 0 ? 1 : 0
})
const PILE_POSE = [
  'translate(7px, 8px) rotate(1.6deg)',
  'translate(-5px, 13px) rotate(-1.4deg)',
  'translate(10px, 18px) rotate(2.4deg)',
]

const hints = computed(() => {
  if (!current.value) return null
  const p = store.progressOf(deckId.value, current.value.id)
  const now = store.state.now
  const ms = previewIntervals(p, now, store.deadlineOf(deckId.value, now))
  return { 1: formatInterval(ms[1]), 2: formatInterval(ms[2]), 3: formatInterval(ms[3]), 4: formatInterval(ms[4]) } as Record<Grade, string>
})

function flip() {
  if (current.value) flipped.value = true
}

// ---- foglio rosso ----
const redSheet = computed(() => store.state.settings.redSheet)
const cardRef = ref<{ sheetDown: boolean, liftSheet: () => void, revealNext: () => void } | null>(null)
function toggleSheet() {
  store.updateSettings({ redSheet: !redSheet.value })
  show(redSheet.value ? 'Foglio rosso sulle risposte' : 'Foglio rosso tolto: le risposte si vedono subito')
}
// la prima volta spiego come si usa
const SHEET_HINT = 'memora:v1:hint-sheet-2'
function onSheetShown() {
  try {
    if (localStorage.getItem(SHEET_HINT)) return
    localStorage.setItem(SHEET_HINT, '1')
  }
  catch { return }
  show('Tocca il foglio rosso per scoprire una parola chiave alla volta, o premi Scopri tutto', 5000)
}

// ---- voto, segno sulla carta e serie di risposte giuste ----
const mark = ref<Grade | null>(null)
let markTimer: ReturnType<typeof setTimeout> | undefined
let pendingNext: (() => void) | null = null
const streak = ref(0)
const bestStreak = ref(0)
const MILESTONES = new Set([5, 10, 15, 20, 30, 40, 50, 75, 100])

function dropMark() {
  clearTimeout(markTimer)
  pendingNext = null
  mark.value = null
}
/** passa subito alla carta dopo, senza aspettare che il segno finisca */
function flushMark() {
  const next = pendingNext
  dropMark()
  next?.()
}
onBeforeUnmount(dropMark)

function grade(g: Grade, from?: EventTarget | null) {
  // un secondo tocco mentre c'è il segno: si va avanti subito
  if (mark.value) return flushMark()
  const card = current.value
  if (!card || !flipped.value) return
  store.review(deckId.value, card.id, g)

  streak.value = g >= 3 ? streak.value + 1 : 0
  bestStreak.value = Math.max(bestStreak.value, streak.value)
  const button = from instanceof Element ? from : document.querySelector(`.grades .grade[data-grade="${g}"]`)
  cheer.answer(g, button)
  if (g >= 3 && MILESTONES.has(streak.value)) {
    cheer.milestone()
    show(`${streak.value} giuste di fila!`)
  }

  const next = () => advance(card.id, g)
  if (!cheer.effects.value) return next()
  mark.value = g
  pendingNext = next
  markTimer = setTimeout(flushMark, cheer.markMs(g))
}

function advance(cardId: string, g: Grade) {
  if (queue.value[0] !== cardId) return
  results[g]++
  if (g <= 2 && !missed.value.includes(cardId)) missed.value.push(cardId)

  const rest = queue.value.slice(1)
  const p = store.progressOf(deckId.value, cardId)
  if (g === 1) {
    rest.splice(Math.min(3, rest.length), 0, cardId)
  }
  else if (g === 2 && mode.value === 'srs' && p && p.interval < 1) {
    rest.splice(Math.min(8, rest.length), 0, cardId)
  }
  else {
    done.value++
  }
  queue.value = rest
  flipped.value = false
}

const GRADES: { grade: Grade, label: string }[] = [
  { grade: 1, label: 'Di nuovo' },
  { grade: 2, label: 'Difficile' },
  { grade: 3, label: 'Bene' },
  { grade: 4, label: 'Facile' },
]

// ---- fine sessione ----
const moreNew = computed(() => {
  if (mode.value !== 'srs') return 0
  return scopedCards().filter(c => !store.progressOf(deckId.value, c.id)).length
})

const retryLink = computed(() => ({
  path: `/deck/${deckId.value}/study`,
  query: { mode: 'retry', ids: missed.value.join(','), ...(tag.value ? { tag: tag.value } : {}) },
}))

// ---- modifiche al volo ----
const editorOpen = ref(false)
const noteOpen = ref(false)

function onSave(patch: CardEditorPatch) {
  if (!current.value) return
  store.updateCard(deckId.value, current.value.id, patch)
  editorOpen.value = false
  show('Carta salvata')
}
function onSaveNote(text: string) {
  if (!current.value) return
  const had = !!current.value.note
  store.updateCard(deckId.value, current.value.id, { note: text })
  noteOpen.value = false
  show(text.trim() ? 'Post-it attaccato' : had ? 'Post-it staccato' : 'Niente da attaccare')
}
function onDelete() {
  if (!current.value) return
  const id = current.value.id
  store.deleteCard(deckId.value, id)
  queue.value = queue.value.filter(x => x !== id)
  total.value = Math.max(done.value, total.value - 1)
  editorOpen.value = false
  flipped.value = false
  show('Carta eliminata')
}

// ---- tastiera (computer) ----
function onKey(e: KeyboardEvent) {
  if (editorOpen.value || noteOpen.value || readTarget.value || e.metaKey || e.ctrlKey || e.altKey) return
  const target = e.target as HTMLElement | null
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
  if (!flipped.value && (e.key === ' ' || e.key === 'Enter')) {
    e.preventDefault()
    flip()
  }
  else if (flipped.value && (e.key === ' ' || e.key === 'Enter') && cardRef.value?.sheetDown) {
    e.preventDefault()
    cardRef.value.revealNext()
  }
  else if (flipped.value && ['1', '2', '3', '4'].includes(e.key)) {
    e.preventDefault()
    grade(Number(e.key) as Grade)
  }
  else if (flipped.value && e.key === ' ') {
    e.preventDefault()
    grade(3)
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const backTo = computed(() => ({ path: `/deck/${deckId.value}`, query: tag.value ? { tag: tag.value } : {} }))
</script>

<template>
  <main class="study">
    <header class="study-bar">
      <NuxtLink :to="backTo" class="icon-btn" aria-label="Chiudi la sessione">
        <Icon name="close" />
      </NuxtLink>
      <div class="study-title">
        <span class="study-mode">{{ modeTitle }}<template v-if="tag">: {{ tag }}</template></span>
        <span v-if="!finished && total" class="study-count">{{ queue.length }} {{ queue.length === 1 ? 'carta nella pila' : 'carte nella pila' }}</span>
      </div>
      <div class="bar-tools">
        <button
          type="button"
          class="icon-btn sheet-toggle"
          :aria-pressed="redSheet"
          aria-label="Foglio rosso sulle parole chiave"
          title="Foglio rosso sulle parole chiave"
          @click="toggleSheet"
        >
          <Icon name="sheet" />
        </button>
        <button type="button" class="icon-btn" :disabled="!current" aria-label="Modifica questa carta" @click="editorOpen = true">
          <Icon name="edit" />
        </button>
      </div>
    </header>

    <template v-if="!deck">
      <section class="study-end">
        <h1 class="page-title">Mazzo non trovato</h1>
        <p><NuxtLink to="/" class="btn btn-primary">Vai alla scrivania</NuxtLink></p>
      </section>
    </template>

    <template v-else-if="current">
      <section class="study-card">
        <div class="hand">
          <span
            v-for="n in pileLayers"
            :key="n"
            class="pile-layer"
            :style="{ transform: PILE_POSE[n - 1], zIndex: -n, '--deck': `var(--deck-${deck.color})` }"
            aria-hidden="true"
          />
          <Transition name="next" mode="out-in">
            <FlashCard
              :key="`${current.id}-${reviewed}`"
              ref="cardRef"
              :card="current"
              :flipped="flipped"
              :label="deck.title"
              :number="currentNumber"
              :seen="store.progressOf(deckId, current.id)?.last ?? null"
              :color="deck.color"
              :tag-index="currentTagIndex"
              :sheet="redSheet"
              :mark="mark"
              :sources="deck.sources"
              @flip="flip"
              @read="onRead"
              @note="noteOpen = true"
              @sheet-shown="onSheetShown"
            />
          </Transition>
        </div>
      </section>

      <footer class="study-actions">
        <button v-if="!flipped" type="button" class="btn btn-primary btn-big btn-block" aria-keyshortcuts="Space Enter" @click="flip">
          Gira la carta<kbd class="key" aria-hidden="true">Spazio</kbd>
        </button>
        <div v-else class="grades" role="group" aria-label="Quanto la sapevi?">
          <button
            v-for="g in GRADES"
            :key="g.grade"
            type="button"
            class="grade"
            :class="{ chosen: mark === g.grade }"
            :data-grade="g.grade"
            :aria-keyshortcuts="String(g.grade)"
            @click="grade(g.grade, $event.currentTarget)"
          >
            <kbd class="key" aria-hidden="true">{{ g.grade }}</kbd>
            <span class="grade-label">{{ g.label }}</span>
            <span v-if="hints" class="grade-hint">{{ hints[g.grade] }}</span>
          </button>
        </div>
      </footer>
    </template>

    <section v-else-if="started" class="study-end">
      <template v-if="reviewed">
        <div class="end-head">
          <h1 class="page-title">{{ fromLearn ? 'Lezione finita' : 'Pila finita' }}</h1>
          <span v-if="!missed.length" class="end-sticker"><GradeMark :grade="4" /></span>
        </div>
        <p class="lead">
          Hai ripassato {{ done }} {{ done === 1 ? 'carta' : 'carte' }}.
          <template v-if="missed.length">{{ missed.length }} {{ missed.length === 1 ? 'ti ha dato problemi' : 'ti hanno dato problemi' }}.</template>
          <template v-else>Nessun errore.</template>
          <template v-if="bestStreak >= 3"> La serie più lunga: {{ bestStreak }} giuste di fila.</template>
        </p>
        <ul class="tally">
          <li v-for="g in GRADES" :key="g.grade" class="grade" :data-grade="g.grade">
            <strong>{{ results[g.grade] }}</strong>
            <span class="grade-label">{{ g.label }}</span>
          </li>
        </ul>
      </template>
      <template v-else>
        <h1 class="page-title">Niente da studiare qui</h1>
        <p class="lead">
          <template v-if="mode === 'srs'">Le carte di questo mazzo tornano più avanti. Puoi ripassarle tutte adesso o fare una simulazione orale.</template>
          <template v-else-if="mode === 'hard'">Non ci sono carte segnate come difficili.</template>
          <template v-else>Non ci sono carte da mostrare.</template>
        </p>
      </template>

      <div class="end-actions">
        <NuxtLink v-if="fromLearn" class="btn btn-primary btn-block" :to="{ path: `/deck/${deckId}/learn`, query: tag ? { tag } : {} }">
          Prossima lezione
        </NuxtLink>
        <NuxtLink v-if="missed.length" class="btn btn-block" :class="{ 'btn-primary': !fromLearn }" :to="retryLink">
          {{ missed.length === 1 ? 'Ripassa quella sbagliata' : `Ripassa le ${missed.length} sbagliate` }}
        </NuxtLink>
        <button v-if="moreNew" type="button" class="btn btn-block" @click="buildQueue">
          Prendi altre carte nuove ({{ moreNew }})
        </button>
        <NuxtLink
          v-if="mode === 'srs' && !reviewed"
          class="btn btn-block"
          :to="{ path: `/deck/${deckId}/study`, query: { mode: 'all', ...(tag ? { tag } : {}) } }"
        >
          Ripassa tutto
        </NuxtLink>
        <NuxtLink class="btn btn-block" :to="{ path: `/deck/${deckId}/exam`, query: tag ? { tag } : {} }">Simulazione orale</NuxtLink>
        <NuxtLink class="btn btn-block" :to="backTo">Torna allo schedario</NuxtLink>
      </div>
    </section>

    <template v-if="deck">
      <CardEditor
        :open="editorOpen"
        :card="current ?? null"
        :deck-tags="deck.tags"
        :sources="deck.sources"
        @save="onSave"
        @delete="onDelete"
        @close="editorOpen = false"
      />
      <NoteEditor :open="noteOpen" :note="current?.note" @save="onSaveNote" @close="noteOpen = false" />
      <SourceSheet :deck-id="deck.id" :sources="deck.sources ?? []" :target="readTarget" @close="readTarget = null" />
    </template>
  </main>
</template>

<style scoped>
.hand {
  position: relative;
  isolation: isolate;
  height: 100%;
}

/* la pila di carte ancora da studiare, sotto quella in mano */
.pile-layer {
  position: absolute;
  inset: 0;
  border-radius: 6px;
  background: color-mix(in srgb, var(--paper) 84%, var(--deck));
  box-shadow: var(--lift-1);
  transition: transform 0.3s ease;
}

.study-bar { grid-template-columns: 92px 1fr 92px; }
.bar-tools { display: flex; justify-content: flex-end; gap: 4px; }
.sheet-toggle :deep(path:last-child) { opacity: 0.35; }
.sheet-toggle[aria-pressed='true'] :deep(path:last-child) { fill: var(--sheet); opacity: 1; }

.grades {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}

.study-end { padding: 24px 0 calc(var(--safe-bottom) + 32px); overflow-y: auto; }

.tally {
  list-style: none;
  padding: 0;
  margin: 20px 0 0;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}
.tally .grade { cursor: default; box-shadow: var(--lift-1); }
.tally strong { font-size: 1.4rem; font-variant-numeric: tabular-nums; }
</style>
