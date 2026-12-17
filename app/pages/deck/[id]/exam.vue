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
const STAMP: Record<Verdict, string> = { 1: 'non saputa', 2: 'parziale', 3: 'saputa' }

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
      </p>

      <div class="deal" aria-hidden="true" :style="{ '--deck': `var(--deck-${deck.color})` }">
        <span v-for="n in Math.min(count, 5)" :key="n" class="deal-card" :style="{ '--i': n - 1, '--n': Math.min(count, 5) }" />
      </div>

      <div class="counter" role="group" aria-label="Numero di domande">
        <button type="button" class="icon-btn counter-btn" :disabled="count <= 1" aria-label="Una domanda in meno" @click="count--">−</button>
        <output class="counter-value" aria-live="polite">{{ count }} {{ count === 1 ? 'domanda' : 'domande' }}</output>
        <button type="button" class="icon-btn counter-btn" :disabled="count >= maxCount" aria-label="Una domanda in più" @click="count++">+</button>
      </div>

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
            :color="deck.color"
            :tag-index="tagIndexOf(current)"
            :notes="false"
            @flip="reveal"
          />
        </Transition>
      </section>
      <footer class="study-actions">
        <template v-if="!revealed">
          <p class="clock" aria-live="off">Stai rispondendo da {{ clock }}</p>
          <button type="button" class="btn btn-primary btn-big btn-block" @click="reveal">Gira la carta</button>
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

    <section v-else-if="phase === 'done'" class="exam-page">
      <h1 class="page-title">{{ known }} su {{ results.length }}</h1>
      <p class="lead">
        <template v-if="known === results.length">Tutte sapute. Prova un'altra estrazione.</template>
        <template v-else>Quelle che non sapevi sono finite tra le difficili.</template>
      </p>
      <ol class="results">
        <li v-for="r in results" :key="r.card.id" class="result paper">
          <span class="result-num">n. {{ numberOf(r.card) }}</span>
          <span class="result-q">{{ plainText(r.card.front) }}</span>
          <span class="stamp" :data-verdict="r.verdict">{{ STAMP[r.verdict] }}</span>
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
  border-radius: 3px;
  background:
    repeating-linear-gradient(45deg, transparent 0 7px, color-mix(in srgb, var(--deck) 65%, #000 6%) 7px 9px),
    var(--deck);
  border: 5px solid var(--paper);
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
.stamp {
  justify-self: end;
  margin-top: 8px;
  padding: 2px 10px;
  border: 2.5px solid currentColor;
  border-radius: 6px;
  font-weight: 800;
  font-size: 0.95rem;
  letter-spacing: 0.02em;
  transform: rotate(-5deg);
  opacity: 0.85;
}
.stamp[data-verdict='1'] { color: var(--pen-red); }
.stamp[data-verdict='2'] { color: var(--ink-soft); }
.stamp[data-verdict='3'] { color: var(--pen); }
</style>
