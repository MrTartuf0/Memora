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
  /** foglio rosso sopra la risposta: le parole chiave restano nascoste finché non lo togli */
  sheet?: boolean
  /** quando è stata ripassata l'ultima volta (ms): va nel campo Data stampato sulla scheda */
  seen?: number | null
}>(), { color: 'white', tagIndex: -1, notes: true, sheet: false, seen: null })

const emit = defineEmits<{ flip: [], note: [], sheetShown: [] }>()

// ---- campi stampati in alto: No. e Data, compilati a mano ----
const seenLabel = computed(() => {
  if (!props.seen) return ''
  const d = new Date(props.seen)
  return `${d.getDate()}/${d.getMonth() + 1}`
})
const seenAria = computed(() => (props.seen
  ? `Ultimo ripasso ${new Date(props.seen).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}`
  : 'Mai ripassata'))

// ---- immagine ----
const side = computed(() => imageSide(props.card.image))
const viewer = ref<string | null>(null)

// ---- foglio rosso ----
// copre la risposta solo se c'è qualcosa da nascondere: parole chiave in grassetto o un'immagine sul retro
const hasHidden = computed(() => /\*\*(?!\s)[^*]+?\*\*|__(?!\s)[^_]+?__/.test(props.card.back) || side.value === 'back')
const covered = ref<HTMLElement | null>(null)
const sheetTop = ref(0)
const lifting = ref(false)
const lifted = ref(false)
const sheetDown = computed(() => props.sheet && props.flipped && hasHidden.value && !lifted.value)

watch(sheetDown, (down) => { if (down) emit('sheetShown') }, { immediate: true })

function liftSheet() {
  if (!sheetDown.value || lifting.value) return
  lifting.value = true
  setTimeout(() => { lifted.value = true }, 260)
}

// trascinando la linguetta il foglio scende e scopre la risposta una riga alla volta
let drag: { id: number, y0: number, top0: number, moved: boolean } | null = null
const maxTop = () => covered.value?.offsetHeight ?? 0
function onTabDown(e: PointerEvent) {
  e.preventDefault()
  ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  drag = { id: e.pointerId, y0: e.clientY, top0: sheetTop.value, moved: false }
}
function onTabMove(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return
  const dy = e.clientY - drag.y0
  if (Math.abs(dy) > 4) drag.moved = true
  sheetTop.value = Math.min(maxTop(), Math.max(0, drag.top0 + dy))
}
function onTabUp() {
  if (!drag) return
  const moved = drag.moved
  drag = null
  if (!moved || sheetTop.value >= maxTop() - 28) liftSheet()
}

defineExpose({ sheetDown, liftSheet })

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
        <div class="fc-scroll fc-front dotted">
          <header class="fc-head">
            <span class="fc-sticker" aria-hidden="true" />
            <span class="fc-label">{{ label }}</span>
            <span v-if="number" class="fc-field" :aria-label="`Carta numero ${number}`">
              <span class="fc-field-name" aria-hidden="true">No.</span>
              <span class="fc-field-value" aria-hidden="true">{{ number }}</span>
            </span>
            <span class="fc-field" :aria-label="seenAria" :title="seenAria">
              <span class="fc-field-name" aria-hidden="true">Data</span>
              <span class="fc-field-value" aria-hidden="true">{{ seenLabel }}</span>
            </span>
          </header>
          <MdText class="fc-question" :text="card.front" />
          <CardImage v-if="card.image && side === 'front'" class="fc-image" :image="card.image" @open="viewer = $event" />
        </div>
      </article>

      <article v-else key="back" class="fc-face" aria-live="polite">
        <span v-if="tag" class="fc-tab">{{ tag }}</span>
        <div class="fc-scroll fc-back dotted">
          <header class="fc-head">
            <span class="fc-sticker" aria-hidden="true" />
            <span class="fc-label">{{ label }}</span>
            <span v-if="number" class="fc-field" :aria-label="`Carta numero ${number}`">
              <span class="fc-field-name" aria-hidden="true">No.</span>
              <span class="fc-field-value" aria-hidden="true">{{ number }}</span>
            </span>
            <span class="fc-field" :aria-label="seenAria" :title="seenAria">
              <span class="fc-field-name" aria-hidden="true">Data</span>
              <span class="fc-field-value" aria-hidden="true">{{ seenLabel }}</span>
            </span>
          </header>
          <MdText class="fc-question-small" :text="card.front" />
          <div ref="covered" class="fc-covered" :class="{ inked: sheet }">
            <MdText v-if="card.back" class="fc-answer" :text="card.back" />
            <p v-else class="fc-empty">Questa carta non ha ancora una risposta: aggiungila con la matita in alto.</p>
            <CardImage v-if="card.image && side === 'back'" class="fc-image" :image="card.image" @open="viewer = $event" />
            <div
              v-if="sheetDown"
              class="red-sheet"
              :class="{ lifting }"
              :style="{ top: `${sheetTop - 8}px` }"
            >
              <span
                class="red-sheet-tab"
                aria-hidden="true"
                @pointerdown="onTabDown"
                @pointermove="onTabMove"
                @pointerup="onTabUp"
                @pointercancel="onTabUp"
              />
              <button type="button" class="red-sheet-body" aria-label="Foglio rosso sulle parole chiave: tocca per toglierlo" @click="liftSheet" />
            </div>
          </div>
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
    <ImageViewer :url="viewer" :caption="card.image?.caption" @close="viewer = null" />
  </div>
</template>

<style scoped>
.fc {
  --line: calc(var(--grid) * 2);
  height: 100%;
  min-height: 280px;
}

.fc-face {
  position: relative;
  height: 100%;
  border-radius: 6px;
  background: var(--paper);
  color: var(--ink);
  box-shadow: var(--lift-2);
}

/* la bandierina adesiva dell'argomento: punta colorata fuori dalla scheda, coda trasparente sopra la carta.
   Stessa posizione e stesso colore per tutte le carte dell'argomento. */
.fc-tab {
  position: absolute;
  z-index: 2;
  bottom: calc(100% - 13px);
  left: calc(16px + var(--tab-x));
  max-width: 45%;
  padding: 4px 11px 17px;
  border-radius: 2px 2px 0 0;
  background:
    linear-gradient(to bottom, color-mix(in srgb, var(--tab) 94%, transparent) 0 calc(100% - 13px), color-mix(in srgb, var(--tab) 34%, transparent) calc(100% - 13px));
  color: #2a2825;
  font-size: 0.8rem;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  box-shadow: 0 1px 1.5px rgba(40, 30, 15, 0.14);
}

.fc-scroll {
  height: 100%;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  border-radius: 6px;
}

/* ---- la scheda a puntini: un puntino ogni 14 px, il testo cammina sulle righe di puntini ---- */
.fc-front,
.fc-back {
  --dot-x: calc(var(--pad-x) - var(--grid) / 2);
  --dot-y: 0px;
}
.fc-front {
  --pad-x: 21px;
  cursor: pointer;
  padding: 0 var(--pad-x) 28px;
}
.fc-back {
  --pad-x: 21px;
  padding: 0 18px 28px var(--pad-x);
}

/* intestazione stampata: bollino del colore del mazzo, nome del mazzo, campi No. e Data */
.fc-head {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  height: calc(var(--grid) * 3);
  padding-bottom: 7px;
}
.fc-sticker {
  flex: none;
  width: 13px;
  height: 13px;
  margin-bottom: 2px;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--deck) 60%, #fff), var(--deck) 62%);
  box-shadow: 0 0.5px 1px rgba(40, 30, 15, 0.35);
}
.fc-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--ink-faint);
}
.fc-field { flex: none; display: inline-flex; align-items: baseline; gap: 4px; }
.fc-field-name { font-size: 0.68rem; font-weight: 650; color: var(--ink-faint); }
.fc-field-value {
  display: inline-block;
  min-width: 2.7em;
  padding: 0 3px;
  border-bottom: 1px solid color-mix(in srgb, var(--ink-faint) 55%, transparent);
  color: var(--pen);
  font-family: var(--font-hand);
  font-size: 1.15rem;
  font-weight: 600;
  line-height: 1;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.fc-question {
  margin-top: var(--grid);
  font-family: var(--font-print);
  font-optical-sizing: auto;
  font-size: 1.375rem;
  font-weight: 500;
  line-height: var(--line);
  letter-spacing: -0.005em;
}
.fc-question :deep(p), .fc-question :deep(ul), .fc-question :deep(ol) { margin: 0; }

/* ---- retro: la risposta scritta sulla griglia ---- */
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
  /* due righe di griglia: c'è posto per la linguetta del foglio rosso */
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

/* ---- immagine fissata sulla carta ---- */
.fc-image { margin: 26px 6px 6px; }
.fc-front .fc-image { margin-top: 22px; }

/* ---- foglio rosso ---- */
.fc-covered { position: relative; }
/* con il foglio rosso le parole chiave sono scritte in rosso: sotto il foglio spariscono */
.fc-covered.inked .fc-answer :deep(mark) {
  background: none;
  color: var(--sheet-ink);
  font-weight: 700;
}

.red-sheet {
  position: absolute;
  z-index: 2;
  left: -12px;
  right: -10px;
  bottom: -12px;
  min-height: 40px;
  border-radius: 3px;
  background: var(--sheet);
  /* come un filtro rosso: il rosso sparisce, il nero resta leggibile */
  mix-blend-mode: multiply;
  box-shadow: inset 0 0 0 1.5px rgba(110, 0, 8, 0.45);
  transition: opacity 0.26s ease, transform 0.26s ease;
}
.red-sheet.lifting { opacity: 0; transform: translateY(28px) rotate(1.5deg); pointer-events: none; }

.red-sheet-body {
  position: absolute;
  inset: 0;
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}

/* la linguetta da tirare */
.red-sheet-tab {
  position: absolute;
  top: -22px;
  left: 50%;
  width: 76px;
  height: 23px;
  margin-left: -38px;
  border-radius: 9px 9px 0 0;
  background: var(--sheet);
  box-shadow: inset 0 1.5px 0 rgba(110, 0, 8, 0.45), inset 1.5px 0 0 rgba(110, 0, 8, 0.45), inset -1.5px 0 0 rgba(110, 0, 8, 0.45);
  cursor: grab;
  touch-action: none;
}
.red-sheet-tab::before {
  content: '';
  position: absolute;
  left: 24px;
  right: 24px;
  top: 8px;
  height: 7px;
  border-top: 2px solid rgba(60, 0, 4, 0.55);
  border-bottom: 2px solid rgba(60, 0, 4, 0.55);
}
.red-sheet-tab:active { cursor: grabbing; }

@media (prefers-reduced-motion: reduce) {
  .red-sheet { transition: opacity 0.12s; }
  .red-sheet.lifting { transform: none; }
}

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
