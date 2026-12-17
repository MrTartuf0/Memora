<script setup lang="ts">
import type { CardData } from '~/utils/types'

const route = useRoute()
const store = useMemora()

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

function start() {
  picked.value = shuffle(pool.value).slice(0, count.value).map(c => c.id)
  for (const k of Object.keys(verdicts)) delete verdicts[k]
  index.value = 0
  revealed.value = false
  phase.value = 'run'
  startTimer()
}

function reveal() {
  revealed.value = true
  stopTimer()
}

const VERDICTS: { value: Verdict, label: string }[] = [
  { value: 1, label: 'Non la sapevo' },
  { value: 2, label: 'Parziale' },
  { value: 3, label: 'La sapevo' },
]
const VERDICT_LABEL: Record<Verdict, string> = { 1: 'Non la sapevo', 2: 'Parziale', 3: 'La sapevo' }

function judge(v: Verdict) {
  const card = current.value
  if (!card) return
  verdicts[card.id] = v
  store.review(deckId.value, card.id, v)
  if (index.value + 1 < picked.value.length) {
    index.value++
    revealed.value = false
    startTimer()
  }
  else {
    phase.value = 'done'
  }
}

const results = computed(() => picked.value
  .map(id => ({ card: deck.value?.cards.find(c => c.id === id), verdict: verdicts[id] }))
  .filter((r): r is { card: CardData, verdict: Verdict } => !!r.card && !!r.verdict))
const known = computed(() => results.value.filter(r => r.verdict === 3).length)
const toReview = computed(() => results.value.filter(r => r.verdict < 3).map(r => r.card.id))

function onKey(e: KeyboardEvent) {
  if (phase.value !== 'run' || e.metaKey || e.ctrlKey || e.altKey) return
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
        <span v-if="phase === 'run'" class="study-count">Domanda <span class="num">{{ index + 1 }}</span> di <span class="num">{{ picked.length }}</span></span>
      </div>
      <span />
    </header>

    <section v-if="!deck" class="exam-setup">
      <h1 class="page-title">Mazzo non trovato</h1>
      <p><NuxtLink to="/" class="btn btn-primary">Vai ai mazzi</NuxtLink></p>
    </section>

    <section v-else-if="phase === 'setup'" class="exam-setup">
      <h1 class="page-title">Come all'orale</h1>
      <p class="lead">
        Estraggo delle domande a caso da <strong>{{ deck.title }}</strong><template v-if="tag"> (solo {{ tag }})</template>.
        Rispondi ad alta voce prima di guardare la risposta, poi giudica come è andata.
      </p>

      <div class="counter" role="group" aria-label="Numero di domande">
        <button type="button" class="icon-btn counter-btn" :disabled="count <= 1" aria-label="Una domanda in meno" @click="count--">−</button>
        <output class="counter-value" aria-live="polite"><span class="num">{{ count }}</span> {{ count === 1 ? 'domanda' : 'domande' }}</output>
        <button type="button" class="icon-btn counter-btn" :disabled="count >= maxCount" aria-label="Una domanda in più" @click="count++">+</button>
      </div>

      <button type="button" class="btn btn-primary btn-big btn-block" :disabled="!pool.length" @click="start">
        <Icon name="voice" />
        Estrai {{ count }} {{ count === 1 ? 'domanda' : 'domande' }}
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
            @flip="reveal"
          />
        </Transition>
      </section>
      <footer class="study-actions">
        <template v-if="!revealed">
          <p class="clock" aria-live="off">Stai rispondendo da <span class="num">{{ clock }}</span></p>
          <button type="button" class="btn btn-primary btn-big btn-block" @click="reveal">Mostra risposta</button>
        </template>
        <div v-else class="verdicts" role="group" aria-label="Com'è andata?">
          <button
            v-for="v in VERDICTS"
            :key="v.value"
            type="button"
            class="grade"
            :data-grade="v.value"
            @click="judge(v.value)"
          >
            <span class="grade-label">{{ v.label }}</span>
          </button>
        </div>
      </footer>
    </template>

    <section v-else-if="phase === 'done'" class="exam-setup">
      <h1 class="page-title">{{ known }} su {{ results.length }} sapute</h1>
      <p class="lead">
        <template v-if="known === results.length">Tutte giuste. Prova un'altra estrazione.</template>
        <template v-else>Le domande che non sapevi sono finite tra le difficili.</template>
      </p>
      <ol class="exam-results paper">
        <li v-for="r in results" :key="r.card.id">
          <span class="exam-q">{{ plainText(r.card.front) }}</span>
          <span class="exam-v" :data-verdict="r.verdict">{{ VERDICT_LABEL[r.verdict] }}</span>
        </li>
      </ol>
      <div class="end-actions">
        <button type="button" class="btn btn-primary btn-block" @click="start">Nuova estrazione</button>
        <NuxtLink
          v-if="toReview.length"
          class="btn btn-block"
          :to="{ path: `/deck/${deckId}/study`, query: { mode: 'retry', ids: toReview.join(','), ...(tag ? { tag } : {}) } }"
        >
          Ripassa quelle che non sapevi
        </NuxtLink>
        <NuxtLink class="btn btn-block" :to="backTo">Torna al mazzo</NuxtLink>
      </div>
    </section>
  </main>
</template>

<style scoped>
.exam-setup { padding: 16px 0 calc(var(--safe-bottom) + 32px); overflow-y: auto; }
.study-bar { margin-bottom: 14px; }
.study-actions { padding-top: 12px; }

.counter {
  display: grid;
  grid-template-columns: 52px 1fr 52px;
  align-items: center;
  margin: 26px 0 18px;
  padding: 6px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--paper) 62%, transparent);
  color: var(--text);
}
.counter-btn { width: 52px; height: 48px; font-size: 1.5rem; font-weight: 700; color: var(--text); }
.counter-btn:disabled { opacity: 0.35; }
.counter-value { text-align: center; font-weight: 700; font-size: 1.125rem; }

.clock { margin: 0 0 10px; text-align: center; color: var(--desk-text-soft); font-variant-numeric: tabular-nums; }

.verdicts { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }

.exam-results { list-style: none; margin: 18px 0 0; padding: 4px 0; }
.exam-results li {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 12px;
  align-items: baseline;
  padding: 12px 16px;
}
.exam-results li + li { border-top: 1px solid var(--rule); }
.exam-q { line-height: 1.4; }
.exam-v { font-size: 0.85rem; font-weight: 700; white-space: nowrap; color: var(--text-faint); }
.exam-v[data-verdict='1'] { color: var(--red); }
.exam-v[data-verdict='3'] { color: var(--ink); }
</style>
