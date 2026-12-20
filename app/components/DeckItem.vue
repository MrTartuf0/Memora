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
    <div class="stack-card dotted">
      <PaperClip class="stack-clip" />
      <span class="stack-tape" aria-hidden="true" />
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

/* le schede sotto quella in cima: il bordo prende un po' del colore del mazzo */
.stack-layer {
  position: absolute;
  inset: 0;
  border-radius: 6px;
  background: color-mix(in srgb, var(--paper) 82%, var(--deck));
  box-shadow: var(--lift-1);
}

/* la scheda in cima: avorio a puntini, tenuta da una graffetta, con un pezzo di washi del colore del mazzo */
.stack-card {
  --line: var(--grid);
  --dot-x: calc(21px - var(--grid) / 2);
  /* righe a 28, 56, 84 px: i puntini cadono 2 px sotto ogni riga, nello spazio tra una riga e l'altra */
  --dot-y: calc(30px - var(--grid) / 2);
  position: relative;
  border-radius: 6px;
  background-color: var(--paper);
  color: var(--ink);
  box-shadow: var(--lift-1);
}

.stack-clip {
  position: absolute;
  top: -27px;
  left: 16px;
  width: 18px;
  z-index: 3;
  pointer-events: none;
}

.stack-tape {
  position: absolute;
  top: -10px;
  right: 16px;
  z-index: 2;
  width: 96px;
  height: 25px;
  background:
    repeating-linear-gradient(-45deg, rgba(255, 255, 255, 0.32) 0 4px, transparent 4px 9px),
    color-mix(in srgb, var(--deck) 72%, transparent);
  box-shadow: 0 1px 1px rgba(60, 40, 10, 0.14);
  transform: rotate(3.5deg);
  clip-path: polygon(0 8%, 5% 0, 10% 9%, 16% 1%, 22% 7%, 100% 0, 96% 24%, 100% 50%, 95% 76%, 100% 100%, 90% 92%, 84% 100%, 0 100%, 4% 72%, 0 46%, 5% 24%);
  pointer-events: none;
}

.stack-title {
  margin: 0;
  padding: var(--line) 21px 0;
  font-family: var(--font-print);
  font-optical-sizing: auto;
  font-size: 1.3rem;
  font-weight: 650;
  line-height: var(--line);
  letter-spacing: -0.01em;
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
.stack-link:focus-visible::after { outline: 3px solid var(--pen); outline-offset: 4px; border-radius: 6px; }

.stack-lines { padding: 0 14px 14px 21px; }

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
  padding: 0 16px;
  border-radius: 999px;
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
