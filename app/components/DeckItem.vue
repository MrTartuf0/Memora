<script setup lang="ts">
import type { Deck } from '~/utils/types'

const props = defineProps<{ deck: Deck }>()
const { deckStats, state } = useMemora()

const stats = computed(() => deckStats(props.deck))
const toStudy = computed(() => stats.value.due + Math.min(stats.value.new, state.settings.newPerSession))

// lo spessore della pila racconta quante carte ci sono
const layers = computed(() => {
  const n = props.deck.cards.length
  return n > 40 ? 3 : n > 15 ? 2 : n > 1 ? 1 : 0
})
const LAYER_POSE = [
  'translate(5px, 6px) rotate(1.4deg)',
  'translate(-4px, 10px) rotate(-1.2deg)',
  'translate(8px, 14px) rotate(2.2deg)',
]

const status = computed(() => {
  const s = stats.value
  if (!s.total) return 'Ancora vuoto'
  const parts: string[] = []
  if (s.due) parts.push(`${s.due} da ripassare`)
  if (s.new) parts.push(`${s.new} mai viste`)
  return parts.length ? parts.join(', ') : 'Tutto ripassato'
})
</script>

<template>
  <article class="stack" :style="{ '--deck': `var(--deck-${deck.color})` }">
    <span
      v-for="n in layers"
      :key="n"
      class="stack-layer"
      :style="{ transform: LAYER_POSE[n - 1], zIndex: -n }"
      aria-hidden="true"
    />
    <div class="stack-card">
      <BinderClip class="stack-clip" />
      <h2 class="stack-title">
        <NuxtLink :to="`/deck/${deck.id}`" class="stack-link">{{ deck.title }}</NuxtLink>
      </h2>
      <div class="stack-lines">
        <p class="stack-line">
          {{ stats.total }} {{ stats.total === 1 ? 'carta' : 'carte' }}<span v-if="deck.origin === 'local'" class="stack-origin">, solo su questo dispositivo</span>
        </p>
        <p class="stack-line stack-status" :class="{ 'has-due': stats.due > 0 }">
          <span>{{ status }}</span>
          <NuxtLink
            v-if="toStudy > 0"
            class="stack-study"
            :to="{ path: `/deck/${deck.id}/study`, query: { mode: 'srs' } }"
            :aria-label="`Studia ${deck.title}`"
          >
            Studia
          </NuxtLink>
        </p>
      </div>
    </div>
  </article>
</template>

<style scoped>
.stack {
  position: relative;
  isolation: isolate;
  margin: 18px 10px 14px 0;
}

/* le schede sotto quella in cima */
.stack-layer {
  position: absolute;
  inset: 0;
  border-radius: 3px;
  background: color-mix(in srgb, var(--deck) 88%, #6d6656);
  box-shadow: var(--lift-1);
}

.stack-card {
  --line: 30px;
  position: relative;
  border-radius: 3px;
  background: var(--deck);
  color: var(--ink);
  box-shadow: var(--lift-1);
}

.stack-clip {
  position: absolute;
  top: -24px;
  left: 50%;
  translate: -50% 0;
  z-index: 3;
  pointer-events: none;
}

.stack-title {
  margin: 0;
  padding: 28px 18px 12px;
  font-family: var(--font-print);
  font-optical-sizing: auto;
  font-size: 1.3rem;
  font-weight: 650;
  line-height: 1.22;
  letter-spacing: -0.01em;
  border-bottom: 2px solid color-mix(in srgb, var(--paper-rule) 80%, transparent);
  overflow-wrap: anywhere;
}

.stack-link {
  color: inherit;
  text-decoration: none;
}
/* tutta la pila è cliccabile */
.stack-link::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
}
.stack-link:focus-visible { outline: none; }
.stack-link:focus-visible::after { outline: 3px solid var(--pen); outline-offset: 4px; border-radius: 4px; }

.stack-lines {
  padding: 0 14px 6px 18px;
  background-image: linear-gradient(to bottom, transparent calc(var(--line) - 1px), color-mix(in srgb, var(--paper-line) 75%, var(--deck)) calc(var(--line) - 1px));
  background-size: 100% var(--line);
}

.stack-line {
  margin: 0;
  min-height: var(--line);
  line-height: var(--line);
  font-size: 0.98rem;
  color: var(--ink-soft);
}
.stack-origin { color: var(--ink-faint); }

.stack-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.stack-status > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.stack-status.has-due { color: var(--ink); font-weight: 650; }

.stack-study {
  position: relative;
  z-index: 2;
  flex: none;
  display: inline-flex;
  align-items: center;
  min-height: 34px;
  margin: 2px 0 6px;
  padding: 0 16px;
  border-radius: 10px;
  background: var(--pen);
  color: #fff;
  box-shadow: 0 2px 0 var(--pen-strong);
  font-weight: 700;
  font-size: 0.95rem;
  line-height: 1;
  text-decoration: none;
}
.stack-study:active { transform: translateY(2px); box-shadow: none; }
</style>
