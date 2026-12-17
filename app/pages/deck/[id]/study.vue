<script setup lang="ts">
import type { CardData, Grade, StudyMode } from '~/utils/types'

const route = useRoute()
const store = useMemora()
const { show } = useToast()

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

useHead(() => ({ title: `${MODE_TITLE[mode.value]} – Memora` }))

// ---- coda della sessione ----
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
  queue.value = ids
  total.value = ids.length
  done.value = 0
  flipped.value = false
  missed.value = []
  results[1] = results[2] = results[3] = results[4] = 0
  started.value = true
}

onMounted(buildQueue)
watch(() => route.fullPath, () => {
  if (route.path.endsWith('/study')) buildQueue()
})

const current = computed(() => {
  const id = queue.value[0]
  return id ? deck.value?.cards.find(c => c.id === id) : undefined
})

// se la carta corrente viene eliminata, la tolgo dalla coda
watch(current, (card) => {
  if (!card && queue.value.length && deck.value) {
    const ids = new Set(deck.value.cards.map(c => c.id))
    queue.value = queue.value.filter(id => ids.has(id))
  }
})

const finished = computed(() => started.value && !queue.value.length)
const reviewed = computed(() => results[1] + results[2] + results[3] + results[4])

const hints = computed(() => {
  if (!current.value) return null
  const p = store.progressOf(deckId.value, current.value.id)
  const ms = previewIntervals(p, store.state.now)
  return { 1: formatInterval(ms[1]), 2: formatInterval(ms[2]), 3: formatInterval(ms[3]), 4: formatInterval(ms[4]) } as Record<Grade, string>
})

function flip() {
  if (current.value) flipped.value = true
}

function grade(g: Grade) {
  const card = current.value
  if (!card || !flipped.value) return
  store.review(deckId.value, card.id, g)
  results[g]++
  if (g <= 2 && !missed.value.includes(card.id)) missed.value.push(card.id)

  const rest = queue.value.slice(1)
  const p = store.progressOf(deckId.value, card.id)
  if (g === 1) {
    rest.splice(Math.min(3, rest.length), 0, card.id)
  }
  else if (g === 2 && mode.value === 'srs' && p && p.interval < 1) {
    rest.splice(Math.min(8, rest.length), 0, card.id)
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

// ---- altre carte nuove a fine sessione ----
const moreNew = computed(() => {
  if (mode.value !== 'srs') return 0
  return scopedCards().filter(c => !store.progressOf(deckId.value, c.id)).length
})

const retryLink = computed(() => ({
  path: `/deck/${deckId.value}/study`,
  query: { mode: 'retry', ids: missed.value.join(','), ...(tag.value ? { tag: tag.value } : {}) },
}))

// ---- modifica al volo ----
const editorOpen = ref(false)
function onSave(patch: { front: string, back: string, tags: string[], source: string }) {
  if (!current.value) return
  store.updateCard(deckId.value, current.value.id, patch)
  editorOpen.value = false
  show('Carta salvata')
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
  if (editorOpen.value || e.metaKey || e.ctrlKey || e.altKey) return
  const target = e.target as HTMLElement | null
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
  if (!flipped.value && (e.key === ' ' || e.key === 'Enter')) {
    e.preventDefault()
    flip()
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

const progressPct = computed(() => (total.value ? Math.round((done.value / total.value) * 100) : 0))
</script>

<template>
  <main class="study">
    <header class="study-bar">
      <NuxtLink :to="{ path: `/deck/${deckId}`, query: tag ? { tag } : {} }" class="icon-btn" aria-label="Chiudi la sessione">
        <Icon name="close" />
      </NuxtLink>
      <div class="study-title">
        <span class="study-mode">{{ MODE_TITLE[mode] }}<template v-if="tag">, {{ tag }}</template></span>
        <span v-if="!finished && total" class="study-count"><span class="num">{{ queue.length }}</span> {{ queue.length === 1 ? 'rimasta' : 'rimaste' }}</span>
      </div>
      <button
        type="button"
        class="icon-btn"
        :disabled="!current"
        aria-label="Modifica questa carta"
        @click="editorOpen = true"
      >
        <Icon name="edit" />
      </button>
    </header>
    <div class="study-progress" role="progressbar" :aria-valuenow="progressPct" aria-valuemin="0" aria-valuemax="100" aria-label="Avanzamento">
      <span :style="{ width: `${progressPct}%` }" />
    </div>

    <template v-if="!deck">
      <section class="study-end">
        <h1 class="page-title">Mazzo non trovato</h1>
        <p><NuxtLink to="/" class="btn btn-primary">Vai ai mazzi</NuxtLink></p>
      </section>
    </template>

    <template v-else-if="current">
      <section class="study-card">
        <Transition name="next" mode="out-in">
          <FlashCard
            :key="`${current.id}-${reviewed}`"
            :card="current"
            :flipped="flipped"
            :label="deck.title"
            @flip="flip"
          />
        </Transition>
      </section>

      <footer class="study-actions">
        <button v-if="!flipped" type="button" class="btn btn-primary btn-big btn-block" @click="flip">
          Mostra risposta
        </button>
        <div v-else class="grades" role="group" aria-label="Quanto la sapevi?">
          <button
            v-for="g in GRADES"
            :key="g.grade"
            type="button"
            class="grade"
            :data-grade="g.grade"
            @click="grade(g.grade)"
          >
            <span class="grade-label">{{ g.label }}</span>
            <span v-if="hints" class="grade-hint">{{ hints[g.grade] }}</span>
          </button>
        </div>
      </footer>
    </template>

    <section v-else-if="started" class="study-end">
      <template v-if="reviewed">
        <h1 class="page-title">Sessione finita</h1>
        <p class="lead">
          Hai ripassato {{ done }} {{ done === 1 ? 'carta' : 'carte' }}.
          <template v-if="missed.length">{{ missed.length }} {{ missed.length === 1 ? 'ti ha dato problemi' : 'ti hanno dato problemi' }}.</template>
          <template v-else>Nessun errore.</template>
        </p>
        <ul class="tally">
          <li v-for="g in GRADES" :key="g.grade" :data-grade="g.grade">
            <strong class="num">{{ results[g.grade] }}</strong> {{ g.label }}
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
        <NuxtLink v-if="missed.length" class="btn btn-primary btn-block" :to="retryLink">
          {{ missed.length === 1 ? 'Ripassa quella sbagliata' : `Ripassa le ${missed.length} sbagliate` }}
        </NuxtLink>
        <button v-if="moreNew" type="button" class="btn btn-block" @click="buildQueue">
          Continua con altre carte nuove ({{ moreNew }})
        </button>
        <NuxtLink
          v-if="mode === 'srs' && !reviewed"
          class="btn btn-block"
          :to="{ path: `/deck/${deckId}/study`, query: { mode: 'all', ...(tag ? { tag } : {}) } }"
        >
          Ripassa tutto
        </NuxtLink>
        <NuxtLink class="btn btn-block" :to="{ path: `/deck/${deckId}/exam`, query: tag ? { tag } : {} }">Simulazione orale</NuxtLink>
        <NuxtLink class="btn btn-block" :to="{ path: `/deck/${deckId}`, query: tag ? { tag } : {} }">Torna al mazzo</NuxtLink>
      </div>
    </section>

    <CardEditor
      v-if="deck"
      :open="editorOpen"
      :card="current ?? null"
      :deck-tags="deck.tags"
      @save="onSave"
      @delete="onDelete"
      @close="editorOpen = false"
    />
  </main>
</template>

<style scoped>
.grades {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}

.study-end { padding: 24px 0 calc(var(--safe-bottom) + 32px); overflow-y: auto; }
.tally {
  list-style: none;
  padding: 0;
  margin: 18px 0 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
}
.tally strong { font-size: 1.25rem; }
</style>
