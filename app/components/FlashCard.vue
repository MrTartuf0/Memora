<script setup lang="ts">
import type { CardData, DeckColor, DeckSource, Grade, SourceRef } from '~/utils/types'
import { refLabel } from '~/utils/sources'

const props = withDefaults(defineProps<{
  card: CardData
  flipped: boolean
  /** nome del mazzo, stampato nell'intestazione */
  label?: string
  /** numero della carta nel mazzo: un punto di riferimento fisso */
  number?: number
  color?: DeckColor
  /** posizione dell'argomento nel mazzo: decide colore e posto della bandierina */
  tagIndex?: number
  /** mostra il pulsante per attaccare un post-it */
  notes?: boolean
  /** foglio rosso sopra la risposta: le parole chiave restano nascoste finché non lo togli */
  sheet?: boolean
  /** quando è stata ripassata l'ultima volta (ms): va nel campo Data stampato sulla scheda */
  seen?: number | null
  /** il voto appena dato: il segno a penna rossa che resta un attimo sulla carta */
  mark?: Grade | null
  /** fonti del mazzo: se la carta rimanda a una di queste, sul retro c'è il tasto per rileggere la pagina */
  sources?: DeckSource[]
}>(), { color: 'white', tagIndex: -1, notes: true, sheet: false, seen: null, mark: null, sources: () => [] })

const emit = defineEmits<{ flip: [], note: [], sheetShown: [], read: [ref: SourceRef] }>()

// ---- rimando alla dispensa: la pagina dove rileggere l'argomento ----
const readRef = computed(() => {
  const ref = props.card.ref
  return ref && props.sources.some(s => s.id === ref.source) ? ref : null
})
const readLabel = computed(() => (readRef.value ? refLabel(readRef.value, props.sources) : ''))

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
const lifting = ref<'' | 'down' | 'left' | 'right'>('')
const lifted = ref(false)
const hiddenLeft = ref(0)
const sheetDown = computed(() => props.sheet && props.flipped && hasHidden.value && !lifted.value)

// le parole chiave sotto il foglio, in ordine di lettura; "peek" = già scoperta (un buco nel foglio)
function keywords(): HTMLElement[] {
  return covered.value ? [...covered.value.querySelectorAll<HTMLElement>('.fc-answer mark')] : []
}
function countHidden() {
  hiddenLeft.value = keywords().filter(m => !m.classList.contains('peek')).length
}

watch(sheetDown, (down) => { if (down) emit('sheetShown') }, { immediate: true })
// il retro compare a fine giro della carta: si contano le parole quando c'è, e di nuovo se la risposta cambia
watch([sheetDown, covered, () => props.card.back], ([down, el]) => { if (down && el) countHidden() }, { flush: 'post' })

/** Toglie il foglio: con un colpo di lato vola via da quella parte. */
function liftSheet(dir: 'down' | 'left' | 'right' = 'down') {
  if (!sheetDown.value || lifting.value) return
  lifting.value = dir
  setTimeout(() => {
    lifted.value = true
    lifting.value = ''
  }, 260)
}

function peek(mark: HTMLElement) {
  mark.classList.add('peek')
  countHidden()
  // scoperte tutte le parole, il foglio se ne va da solo (e mostra anche lo schema)
  if (hiddenLeft.value === 0) setTimeout(() => liftSheet('down'), 420)
}

/** Un tocco sul foglio: scopre la parola toccata, altrimenti la prossima in ordine di lettura. */
function revealNext(target?: EventTarget | null) {
  if (!sheetDown.value || lifting.value) return
  const hit = target instanceof Element ? target.closest('mark') : null
  if (hit instanceof HTMLElement && covered.value?.contains(hit) && !hit.classList.contains('peek')) {
    peek(hit)
    return
  }
  const next = keywords().find(m => !m.classList.contains('peek'))
  if (next) peek(next)
  else liftSheet('down')
}

// il tocco scopre una parola, un colpo di lato toglie tutto il foglio; scorrere in verticale resta libero
let swipe: { x: number, y: number, id: number } | null = null
let dragged = false
function onPointerDown(e: PointerEvent) {
  if (!sheetDown.value) return
  swipe = { x: e.clientX, y: e.clientY, id: e.pointerId }
  dragged = false
}
function onPointerUp(e: PointerEvent) {
  if (!swipe || e.pointerId !== swipe.id) return
  const dx = e.clientX - swipe.x
  const dy = e.clientY - swipe.y
  swipe = null
  // un trascinamento non è un tocco: non scopre parole
  if (Math.hypot(dx, dy) > 10) dragged = true
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.8) liftSheet(dx > 0 ? 'right' : 'left')
}
function onCoveredClick(e: MouseEvent) {
  if (!sheetDown.value) return
  if (dragged) {
    dragged = false
    return
  }
  // sotto il foglio i link non si aprono: il tocco serve a scoprire le parole
  if (e.target instanceof Element && e.target.closest('a')) e.preventDefault()
  revealNext(e.target)
}

// dato il voto, il foglio si toglie: insieme al segno si vede la risposta intera
watch(() => props.mark, (m) => { if (m) liftSheet('down') })

defineExpose({ sheetDown, liftSheet, revealNext })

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
          <MdText class="fc-question on-grid" :text="card.front" />
          <GridSnap v-if="card.image && side === 'front'">
            <CardImage class="fc-image" :image="card.image" @open="viewer = $event" />
          </GridSnap>
        </div>
      </article>

      <article v-else key="back" class="fc-face" :class="{ shake: mark === 1 }" aria-live="polite">
        <GradeMark v-if="mark" :grade="mark" class="fc-mark" :class="{ big: mark === 4 }" />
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
          <MdText class="fc-question-small on-grid" :text="card.front" />
          <div
            ref="covered"
            class="fc-covered"
            :class="{ inked: sheet, 'sheet-on': sheetDown }"
            @pointerdown="onPointerDown"
            @pointerup="onPointerUp"
            @pointercancel="swipe = null"
            @click="onCoveredClick"
          >
            <div v-if="sheetDown" class="sheet-bar" :class="{ going: lifting }">
              <span class="sheet-left" aria-live="polite">
                <template v-if="hiddenLeft">{{ hiddenLeft }} {{ hiddenLeft === 1 ? 'parola nascosta' : 'parole nascoste' }}</template>
                <kbd v-if="hiddenLeft" class="key" aria-hidden="true" title="Spazio scopre la prossima parola">Spazio</kbd>
              </span>
              <button type="button" class="sheet-all" @click.stop="liftSheet('down')">Scopri tutto</button>
            </div>
            <MdText v-if="card.back" class="fc-answer on-grid" :text="card.back" />
            <p v-else class="fc-empty">Questa carta non ha ancora una risposta: aggiungila con la matita in alto.</p>
            <GridSnap v-if="card.image && side === 'back'">
              <CardImage class="fc-image" :image="card.image" @open="viewer = $event" />
            </GridSnap>
            <div v-if="sheetDown" class="red-sheet" :class="lifting && `lifting-${lifting}`" aria-hidden="true" />
          </div>
          <p v-if="card.source || readRef" class="fc-source">
            <span v-if="card.source">{{ card.source }}</span>
            <button
              v-if="readRef"
              type="button"
              class="fc-read"
              :aria-label="`Rileggi sulla dispensa: ${readLabel}`"
              :title="readLabel"
              @click.stop="emit('read', readRef)"
            >
              <Icon name="book" />{{ readRef.page ? `pag. ${readRef.page}` : 'apri' }}
            </button>
          </p>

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
  --line: var(--grid);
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

/* ---- la scheda a puntini: una fila di puntini ogni riga di testo, le parole ci si appoggiano sopra ---- */
.fc-front,
.fc-back {
  --dot-x: calc(var(--pad-x) - var(--grid) / 2);
  /* file di puntini a 16, 44, 72… px dall'alto: le righe di testo partono a 70 px (intestazione 42 + una riga),
     così ogni fila cade 2 px sotto il bordo della riga, nello spazio tra le gambe di una riga e le teste della successiva */
  --dot-y: calc(16px - var(--grid) / 2);
}
.fc-front {
  --pad-x: 21px;
  --pad-r: 21px;
  cursor: pointer;
  padding: 0 var(--pad-r) 28px var(--pad-x);
}
.fc-back {
  --pad-x: 21px;
  --pad-r: 18px;
  padding: 0 var(--pad-r) 28px var(--pad-x);
}

/* intestazione stampata: bollino del colore del mazzo, nome del mazzo, campi No. e Data.
   Come nei quaderni, la striscia dell'intestazione non ha puntini: i numeri scritti a mano non ci inciampano */
.fc-head {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  height: 42px;
  /* la striscia va da bordo a bordo della carta */
  margin: 0 calc(-1 * var(--pad-r)) 0 calc(-1 * var(--pad-x));
  padding: 0 var(--pad-r) 7px var(--pad-x);
  background: var(--paper);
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
  margin-top: var(--line);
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
  font-size: 0.98rem;
  font-style: italic;
  font-weight: 500;
  line-height: var(--line);
  color: var(--ink);
}
.fc-question-small :deep(p) { margin: 0; }
.fc-question-small :deep(mark) { background: none; font-weight: 600; }

.fc-answer {
  /* una riga vuota sopra la risposta: col foglio rosso ci stanno il conto delle parole e Scopri tutto */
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

/* ---- il segno del maestro dopo il voto: grande, sopra la risposta, come sul quaderno ---- */
.fc-mark {
  --mark-width: 4.2;
  position: absolute;
  z-index: 6;
  top: 48%;
  left: 50%;
  width: min(62%, 210px);
  height: auto;
  aspect-ratio: 1;
  transform: translate(-50%, -50%) rotate(-8deg);
  /* inchiostro sulla carta: sopra il testo nero resta nero */
  mix-blend-mode: multiply;
}
.fc-mark.big { width: min(72%, 250px); }
/* la croce scuote un po' la carta, come per dire di no */
.fc-face.shake { animation: fc-shake 0.4s cubic-bezier(0.36, 0.07, 0.19, 0.97); }
@keyframes fc-shake {
  15% { transform: translateX(-7px); }
  35% { transform: translateX(6px); }
  55% { transform: translateX(-4px); }
  75% { transform: translateX(2px); }
}

/* ---- foglio rosso ---- */
.fc-covered { position: relative; }
/* con il foglio rosso le parole chiave sono scritte in rosso: sotto il foglio spariscono */
.fc-covered.inked .fc-answer :deep(mark) {
  background: none;
  color: var(--sheet-ink);
  font-weight: 700;
}
/* si scorre in verticale, il colpo di lato e il tocco li gestisce il foglio */
.fc-covered.sheet-on { touch-action: pan-y; cursor: pointer; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
/* sotto il foglio lo schema non si apre: si vedrebbero le parole nascoste */
.fc-covered.sheet-on :deep(.print) { pointer-events: none; }

.red-sheet {
  position: absolute;
  z-index: 2;
  top: -6px;
  left: -12px;
  right: -10px;
  bottom: -12px;
  min-height: 40px;
  border-radius: 3px;
  background: var(--sheet);
  /* come un filtro rosso: il rosso sparisce, il nero resta leggibile */
  mix-blend-mode: multiply;
  box-shadow: inset 0 0 0 1.5px rgba(110, 0, 8, 0.45);
  pointer-events: none;
  transition: opacity 0.26s ease, transform 0.26s ease;
}
.red-sheet.lifting-down { opacity: 0; transform: translateY(28px); }
.red-sheet.lifting-left { opacity: 0; transform: translateX(-70%) rotate(-4deg); }
.red-sheet.lifting-right { opacity: 0; transform: translateX(70%) rotate(4deg); }

/* ogni parola scoperta è un buco nel foglio: si vede la carta e la parola in rosso */
.fc-covered.sheet-on .fc-answer :deep(mark.peek) {
  position: relative;
  z-index: 3;
  /* il buco si allarga in alto e in basso senza spostare il testo (padding e margine si annullano) */
  padding: 2px 1px;
  margin: 0 -1px;
  background: var(--paper);
  border-radius: 4px;
  box-shadow: 0 0 0 1.5px rgba(90, 0, 6, 0.42);
  -webkit-box-decoration-break: clone;
  box-decoration-break: clone;
  animation: peek 0.18s ease-out;
}
@keyframes peek {
  from { box-shadow: 0 0 0 0 rgba(90, 0, 6, 0.42); opacity: 0.4; }
}

/* sopra il foglio: quante parole restano e il tasto per toglierlo tutto */
.sheet-bar {
  position: absolute;
  z-index: 4;
  left: 0;
  right: -6px;
  bottom: calc(100% + 1px);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  height: 27px;
  transition: opacity 0.2s ease;
}
.sheet-bar.going { opacity: 0; }
.sheet-left { font-size: 0.8rem; font-weight: 650; color: var(--ink-soft); }
.sheet-all {
  min-height: 26px;
  padding: 2px 12px;
  border: 0;
  border-radius: 999px;
  background: var(--sheet);
  color: #fff;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 1px 2px rgba(60, 0, 0, 0.35);
}
.sheet-all:active { transform: translateY(1px); }

@media (prefers-reduced-motion: reduce) {
  .fc-face.shake { animation: none; }
  .red-sheet { transition: opacity 0.12s; }
  .red-sheet[class*='lifting-'] { transform: none; }
  .fc-covered.sheet-on .fc-answer :deep(mark.peek) { animation: none; }
}


.fc-source {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 0 10px;
  margin: var(--line) 0 0;
  line-height: var(--line);
  font-size: 0.82rem;
  color: var(--ink-soft);
  text-align: right;
}
/* il segnapagina che rimanda alla dispensa: un tocco e si apre il PDF alla pagina giusta */
.fc-read {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 11px 0 8px;
  border: 1.5px solid color-mix(in srgb, var(--pen) 70%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--mild-blue) 22%, var(--paper));
  color: var(--pen-strong);
  font-size: 0.8rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}
.fc-read :deep(svg) { width: 15px; height: 15px; }
.fc-read:active { transform: translateY(1px); }

.fc-note-area {
  display: flex;
  justify-content: flex-end;
  margin-top: var(--line);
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
  /* un foglietto appoggiato: copre i puntini sotto la scritta */
  background: color-mix(in srgb, var(--postit-yellow) 22%, var(--paper));
  color: var(--ink-soft);
  font-weight: 650;
  font-size: 0.9rem;
  cursor: pointer;
}
.fc-add-note svg { width: 18px; height: 18px; }
</style>
