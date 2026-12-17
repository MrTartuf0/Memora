<script setup lang="ts">
import type { Deck } from '~/utils/types'

const props = defineProps<{ deck: Deck }>()
const { deckStats, state } = useMemora()

const stats = computed(() => deckStats(props.deck))
const toStudy = computed(() => stats.value.due + Math.min(stats.value.new, state.settings.newPerSession))
const thickness = computed(() => (props.deck.cards.length > 40 ? 2 : props.deck.cards.length > 1 ? 1 : 0))

const status = computed(() => {
  const s = stats.value
  if (!s.total) return 'Ancora vuoto'
  const parts: string[] = []
  if (s.due) parts.push(`${s.due} da ripassare`)
  if (s.new) parts.push(`${s.new} mai viste`)
  if (!parts.length) parts.push('tutto ripassato')
  return parts.join(', ')
})
</script>

<template>
  <article class="deck paper" :data-stack="thickness">
    <header class="deck-head">
      <h2 class="deck-title">
        <NuxtLink :to="`/deck/${deck.id}`" class="deck-link">{{ deck.title }}</NuxtLink>
      </h2>
      <NuxtLink
        v-if="toStudy > 0"
        class="deck-study"
        :to="{ path: `/deck/${deck.id}/study`, query: { mode: 'srs' } }"
        :aria-label="`Studia ${deck.title}`"
      >
        Studia
      </NuxtLink>
    </header>
    <div class="deck-body">
      <p class="deck-line">
        <span class="num">{{ stats.total }}</span> {{ stats.total === 1 ? 'carta' : 'carte' }}<span v-if="deck.origin === 'local'" class="deck-origin">, creato su questo dispositivo</span>
      </p>
      <p class="deck-line" :class="{ 'has-due': stats.due > 0 }">{{ status }}</p>
    </div>
  </article>
</template>

<style scoped>
.deck {
  --line: 32px;
}

/* le schede sotto: il mazzo ha uno spessore */
.deck[data-stack='1'] {
  box-shadow: var(--shadow-paper), 5px 5px 0 -1px var(--paper-soft), 5px 5px 0 0 var(--rule);
}
.deck[data-stack='2'] {
  box-shadow: var(--shadow-paper), 5px 5px 0 -1px var(--paper-soft), 5px 5px 0 0 var(--rule),
    10px 10px 0 -1px var(--paper-soft), 10px 10px 0 0 var(--rule);
}

/* intestazione della scheda, chiusa dalla riga rossa */
.deck-head {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 54px;
  padding: 8px 12px 8px 18px;
  border-bottom: 2px solid color-mix(in srgb, var(--red) 85%, transparent);
}

.deck-title {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-family: var(--font-print);
  font-size: 1.25rem;
  font-weight: 620;
  line-height: 1.25;
  letter-spacing: -0.008em;
  overflow-wrap: anywhere;
}

.deck-link {
  color: inherit;
  text-decoration: none;
}
/* tutta la scheda è cliccabile */
.deck-link::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
}
.deck-link:focus-visible { outline: none; }
.deck-link:focus-visible::after { outline: 3px solid var(--ink); outline-offset: 3px; border-radius: 6px; }

.deck-study {
  position: relative;
  z-index: 2;
  flex: none;
  display: inline-flex;
  align-items: center;
  min-height: 36px;
  padding: 0 14px;
  border-radius: 999px;
  background: var(--ink);
  color: var(--on-ink);
  font-weight: 700;
  font-size: 0.95rem;
  text-decoration: none;
}
.deck-study:hover { background: var(--ink-strong); }

/* righe azzurre sotto il testo */
.deck-body {
  padding: 0 18px 8px;
  background-image: linear-gradient(to bottom, transparent calc(var(--line) - 1px), var(--rule) calc(var(--line) - 1px));
  background-size: 100% var(--line);
}

.deck-line {
  margin: 0;
  line-height: var(--line);
  height: var(--line);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 0.98rem;
  color: var(--text-soft);
}
.deck-line.has-due { color: var(--text); font-weight: 650; }
.deck-origin { color: var(--text-faint); font-weight: 400; }
</style>
