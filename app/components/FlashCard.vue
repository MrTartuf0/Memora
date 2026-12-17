<script setup lang="ts">
import type { CardData, DeckColor } from '~/utils/types'

const props = withDefaults(defineProps<{
  card: CardData
  flipped: boolean
  /** nome del mazzo, stampato nell'intestazione */
  label?: string
  /** numero della carta nel mazzo: un punto di riferimento fisso */
  number?: number
  color?: DeckColor
  /** posizione dell'argomento nel mazzo: decide colore e posto della linguetta */
  tagIndex?: number
  /** mostra il pulsante per attaccare un post-it */
  notes?: boolean
}>(), { color: 'white', tagIndex: -1, notes: true })

const emit = defineEmits<{ flip: [], note: [] }>()

const tag = computed(() => props.card.tags?.[0])
const tabStyle = computed(() => {
  const i = Math.max(0, props.tagIndex)
  return { '--tab': `var(--t${i % 6})`, '--tab-x': `${(i % 4) * 22}%` }
})

function onFrontClick() {
  // si gira solo dalla domanda: sul retro si legge e si scorre senza rigirarla per sbaglio
  if (!props.flipped) emit('flip')
}
</script>

<template>
  <div class="fc tab-colors" :style="[{ '--deck': `var(--deck-${color})` }, tabStyle]">
    <Transition name="flip" mode="out-in">
      <article
        v-if="!flipped"
        key="front"
        class="fc-face"
        role="button"
        tabindex="0"
        aria-label="Domanda: tocca per vedere la risposta"
        @click="onFrontClick"
      >
        <span v-if="tag" class="fc-tab">{{ tag }}</span>
        <div class="fc-scroll fc-front">
          <header class="fc-head">
            <span class="fc-label">{{ label }}</span>
            <span v-if="number" class="fc-num">n. {{ number }}</span>
          </header>
          <MdText class="fc-question" :text="card.front" />
        </div>
      </article>

      <article v-else key="back" class="fc-face" aria-live="polite">
        <span v-if="tag" class="fc-tab">{{ tag }}</span>
        <div class="fc-scroll fc-back">
          <p class="fc-back-head">
            <span v-if="number" class="fc-num">n. {{ number }}</span>
          </p>
          <MdText class="fc-question-small" :text="card.front" />
          <MdText v-if="card.back" class="fc-answer" :text="card.back" />
          <p v-else class="fc-empty">Questa carta non ha ancora una risposta: aggiungila con la matita in alto.</p>
          <p v-if="card.source" class="fc-source">{{ card.source }}</p>

          <div v-if="card.note || notes" class="fc-note-area">
            <button v-if="card.note" type="button" class="fc-note" :disabled="!notes" aria-label="Modifica il post-it" @click="emit('note')">
              <PostIt :tilt="2">{{ card.note }}</PostIt>
            </button>
            <button v-else type="button" class="fc-add-note" @click="emit('note')">
              <Icon name="note" />
              Attacca un post-it
            </button>
          </div>
        </div>
      </article>
    </Transition>
  </div>
</template>

<style scoped>
.fc {
  --head: 52px;
  height: 100%;
  min-height: 280px;
}

.fc-face {
  position: relative;
  height: 100%;
  border-radius: 3px;
  background: var(--paper);
  color: var(--ink);
  box-shadow: var(--lift-2);
}

/* la linguetta dell'argomento: stessa posizione e stesso colore per tutte le carte dell'argomento */
.fc-tab {
  position: absolute;
  bottom: calc(100% - 3px);
  left: calc(14px + var(--tab-x));
  max-width: 45%;
  padding: 3px 12px 5px;
  border-radius: 8px 8px 0 0;
  background: var(--tab);
  color: #23262d;
  font-size: 0.82rem;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  box-shadow: inset 0 -3px 3px -3px rgba(0, 0, 0, 0.25);
}

.fc-scroll {
  height: 100%;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  border-radius: 3px;
}

/* ---- fronte: scheda a righe con intestazione colorata ---- */
.fc-front {
  --line: 32px;
  cursor: pointer;
  padding: 0 20px 28px;
  background-image: linear-gradient(to bottom, transparent 23px, var(--paper-line) 23px, var(--paper-line) 24px, transparent 24px);
  background-size: 100% var(--line);
  background-position: 0 calc(var(--head) + 6px);
  background-attachment: local;
}

.fc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  height: var(--head);
  margin: 0 -20px 6px;
  padding: 0 20px;
  background: color-mix(in srgb, var(--deck) 85%, var(--paper));
  border-bottom: 2px solid var(--paper-rule);
  font-size: 0.88rem;
  font-weight: 650;
  color: var(--ink-soft);
}
.fc-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fc-num { flex: none; font-variant-numeric: tabular-nums; color: var(--ink-faint); font-weight: 650; font-size: 0.88rem; }

.fc-question {
  font-family: var(--font-print);
  font-optical-sizing: auto;
  font-size: 1.375rem;
  font-weight: 500;
  line-height: var(--line);
  letter-spacing: -0.005em;
}
.fc-question :deep(p), .fc-question :deep(ul), .fc-question :deep(ol) { margin: 0; }

/* ---- retro: la risposta scritta sulle righe ---- */
.fc-back {
  --line: 28px;
  padding: 8px 18px 28px 20px;
  background-image: linear-gradient(to bottom, transparent 21px, var(--paper-line) 21px, var(--paper-line) 22px, transparent 22px);
  background-size: 100% var(--line);
  background-position: 0 8px;
  background-attachment: local;
}

.fc-back-head {
  display: flex;
  justify-content: flex-end;
  height: var(--line);
  margin: 0;
  line-height: var(--line);
}

.fc-question-small {
  font-family: var(--font-print);
  font-size: 0.95rem;
  font-style: italic;
  line-height: var(--line);
  color: var(--ink-faint);
}
.fc-question-small :deep(p) { margin: 0; }
.fc-question-small :deep(mark) { background: none; font-weight: 600; }

.fc-answer {
  margin-top: var(--line);
  font-family: var(--font-print);
  font-optical-sizing: auto;
  font-size: 1.08rem;
  line-height: var(--line);
}
.fc-answer :deep(p) { margin: 0 0 var(--line); }
.fc-answer :deep(ul), .fc-answer :deep(ol) { margin: 0 0 var(--line); }
.fc-answer :deep(li) { margin: 0; }
.fc-answer :deep(> :last-child) { margin-bottom: 0; }
.fc-answer :deep(code) { font-size: 0.84em; }

.fc-empty { margin: var(--line) 0 0; line-height: var(--line); color: var(--ink-faint); font-style: italic; }

.fc-source {
  margin: var(--line) 0 0;
  line-height: var(--line);
  font-size: 0.82rem;
  color: var(--ink-faint);
  text-align: right;
}

.fc-note-area {
  display: flex;
  justify-content: flex-end;
  margin-top: 18px;
}
.fc-note {
  max-width: 78%;
  padding: 0;
  border: 0;
  background: none;
  text-align: left;
  cursor: pointer;
}
.fc-note:disabled { cursor: default; }
.fc-note .postit { white-space: pre-line; }

.fc-add-note {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  padding: 6px 12px;
  border: 1.5px dashed color-mix(in srgb, var(--ink-faint) 60%, transparent);
  border-radius: 4px;
  background: color-mix(in srgb, var(--postit-yellow) 22%, transparent);
  color: var(--ink-soft);
  font-weight: 650;
  font-size: 0.9rem;
  cursor: pointer;
}
.fc-add-note svg { width: 18px; height: 18px; }
</style>
