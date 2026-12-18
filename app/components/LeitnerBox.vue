<script setup lang="ts">
import type { Box, CardData } from '~/utils/types'

// Lo schedario: le carte nuove in una pila sul tavolo, le altre nei cinque scomparti.
const props = defineProps<{ deckId: string, cards: CardData[], selected: Box | null }>()
const emit = defineEmits<{ select: [box: Box | null] }>()

const { progressOf, state } = useMemora()

const slots = computed(() => {
  const now = state.now
  const out = Array.from({ length: 6 }, () => ({ count: 0, due: 0 }))
  for (const c of props.cards) {
    const p = progressOf(props.deckId, c.id)
    const b = boxOf(p)
    out[b]!.count++
    if (p && p.due <= now) out[b]!.due++
  }
  return out
})

/** altezza della pila: cresce col numero di carte, con un minimo visibile */
function height(count: number) {
  return count ? Math.min(52, 5 + Math.round(Math.sqrt(count) * 6)) : 0
}

function toggle(b: Box) {
  emit('select', props.selected === b ? null : b)
}

function label(b: Box) {
  const s = slots.value[b]!
  const where = b === 0 ? 'Carte nuove' : `Scomparto ${b}`
  return `${where}: ${s.count} ${s.count === 1 ? 'carta' : 'carte'}${s.due ? `, ${s.due} da ripassare` : ''}. ${BOX_HINTS[b]}`
}

const BOXES: Box[] = [1, 2, 3, 4, 5]
</script>

<template>
  <div class="schedario">
    <button
      type="button"
      class="pile"
      :aria-pressed="selected === 0"
      :aria-label="label(0)"
      @click="toggle(0)"
    >
      <span class="cards" :style="{ '--h': `${height(slots[0]!.count)}px` }" />
      <span class="pile-count">{{ slots[0]!.count }}</span>
      <span class="pile-name">nuove</span>
    </button>

    <div class="box" role="group" aria-label="Scomparti dello schedario">
      <button
        v-for="b in BOXES"
        :key="b"
        type="button"
        class="slot"
        :aria-pressed="selected === b"
        :aria-label="label(b)"
        @click="toggle(b)"
      >
        <span class="cards" :style="{ '--h': `${height(slots[b]!.count)}px` }">
          <span v-if="slots[b]!.due" class="cards-due" :title="`${slots[b]!.due} da ripassare`" />
        </span>
        <span class="slot-front">
          <span class="slot-label">
            <span class="slot-count">{{ slots[b]!.count }}</span>
            <span class="slot-num">{{ b }}</span>
          </span>
        </span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.schedario {
  display: grid;
  grid-template-columns: minmax(54px, 0.9fr) 5fr;
  align-items: end;
  gap: 12px;
}

.cards {
  display: block;
  height: var(--h);
  border-radius: 3px 3px 0 0;
  /* i bordi delle schede, uno sopra l'altro */
  background: repeating-linear-gradient(to top, var(--paper) 0 3px, var(--paper-edge) 3px 4px);
  box-shadow: 0 -1px 0 color-mix(in srgb, var(--paper-edge) 80%, #000 10%);
  transition: height 0.3s ease;
}

/* nuove: una pila appoggiata sul tavolo */
.pile {
  display: grid;
  justify-items: stretch;
  gap: 2px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--desk-ink);
  cursor: pointer;
  text-align: center;
}
.pile .cards { border-radius: 3px; box-shadow: var(--lift-1); margin: 0 4px 6px; }
.pile-count { font-weight: 700; font-size: 1.05rem; font-variant-numeric: tabular-nums; text-shadow: var(--desk-text-shadow); }
.pile-name { font-size: 0.85rem; font-weight: 600; color: var(--desk-ink-soft); margin-top: -4px; text-shadow: var(--desk-text-shadow); }
.pile[aria-pressed='true'] .pile-count { color: var(--pen); text-decoration: underline; text-underline-offset: 3px; }

/* lo schedario di polipropilene satinato: si intravedono il legno e le carte dentro */
.box {
  position: relative;
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 4px;
  padding: 10px 6px 6px;
  border: 1px solid var(--pp-edge);
  border-radius: 8px;
  background: var(--pp);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.7),
    inset 0 -14px 20px -16px rgba(40, 30, 15, 0.25),
    var(--lift-1);
  -webkit-backdrop-filter: blur(3px) saturate(0.8);
  backdrop-filter: blur(3px) saturate(0.8);
}

.slot {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  min-height: 96px;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}
/* le carte scendono dietro il pannello satinato dello scomparto */
.slot .cards { position: relative; margin: 0 4px -26px; }

/* le carte da ripassare sporgono dallo scomparto, con il bordo vermiglio */
.cards-due {
  position: absolute;
  left: 18%;
  right: 18%;
  bottom: calc(100% - 4px);
  height: 12px;
  border-radius: 2px 2px 0 0;
  background: var(--paper);
  border-top: 3px solid var(--pen-red);
  box-shadow: 0 -1px 2px rgba(0, 0, 0, 0.15);
}

.slot-front {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  height: 46px;
  border: 1px solid var(--pp-edge);
  border-radius: 5px;
  background: var(--pp);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.6);
  -webkit-backdrop-filter: blur(2.5px);
  backdrop-filter: blur(2.5px);
}
/* l'etichetta bianca nel portaetichette: numero di carte e scomparto */
.slot-label {
  display: grid;
  justify-items: center;
  min-width: 34px;
  padding: 2px 6px 3px;
  border-radius: 2px;
  background: var(--paper);
  color: var(--ink);
  box-shadow: 0 0.5px 1.5px rgba(40, 30, 15, 0.3);
  line-height: 1.05;
}
.slot-count { font-weight: 700; font-size: 1rem; font-variant-numeric: tabular-nums; }
.slot-num { font-size: 0.68rem; font-weight: 650; color: var(--ink-faint); }

.slot[aria-pressed='true'] .slot-label { background: var(--pen); color: #fff; }
.slot[aria-pressed='true'] .slot-num { color: rgba(255, 255, 255, 0.82); }
.slot:focus-visible, .pile:focus-visible { outline-offset: 3px; }
</style>
