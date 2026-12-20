<script setup lang="ts">
import type { Box, CardData, CardEditorPatch, CardState, DeckColor } from '~/utils/types'
import { DECK_COLORS, DECK_COLOR_LABELS } from '~/utils/types'
import { lessonCards, LESSON_SIZE } from '~/utils/exercises'
import { lessonKey, loadLesson } from '~/utils/lesson'

const route = useRoute()
const store = useMemora()
const { show } = useToast()

const deckId = computed(() => String(route.params.id))
const deck = computed(() => store.getDeck(deckId.value))

useHead(() => ({ title: deck.value ? `${deck.value.title} – Memora` : 'Memora' }))

// ---- argomento (linguette) ----
const tag = ref<string | null>(typeof route.query.tag === 'string' ? route.query.tag : null)
watch(tag, (t) => {
  navigateTo({ query: { ...route.query, tag: t ?? undefined } }, { replace: true })
})
const scoped = computed<CardData[]>(() => {
  const cards = deck.value?.cards ?? []
  return tag.value ? cards.filter(c => c.tags?.includes(tag.value!)) : cards
})
const tagQuery = computed(() => (tag.value ? { tag: tag.value } : {}))

// numero fisso di ogni carta nel mazzo
const numberOf = computed(() => new Map((deck.value?.cards ?? []).map((c, i) => [c.id, i + 1])))

// ---- conteggi ----
const now = computed(() => store.state.now)
function stateOf(card: CardData): CardState {
  return cardState(store.progressOf(deckId.value, card.id), now.value)
}
const stats = computed(() => {
  const s = { total: scoped.value.length, new: 0, due: 0, learning: 0, learned: 0, hard: 0 }
  for (const c of scoped.value) {
    s[stateOf(c)]++
    if (store.isHard(store.progressOf(deckId.value, c.id))) s.hard++
  }
  return s
})
const toStudy = computed(() => stats.value.due + Math.min(stats.value.new, store.state.settings.newPerSession))
// carte per "Impara a livelli": mai passate dalla flashcard, o andate male l'ultima volta
const toLearn = computed(() => lessonCards(scoped.value, id => store.progressOf(deckId.value, id), Number.POSITIVE_INFINITY).length)
// lezione lasciata a metà: si riprende da lì
const lessonNow = computed(() => {
  const saved = loadLesson(lessonKey(deckId.value, tag.value))
  if (!saved) return null
  // aperta ma senza ancora una risposta: è come una lezione nuova
  if (saved.level === 1 && !saved.passed.length && !saved.wrong.length) return null
  if (saved.level < 3) return { level: saved.level, done: saved.passed.length, total: saved.ids.length, left: 0 }
  const left = saved.ids.filter(id => (store.progressOf(deckId.value, id)?.last ?? 0) < saved.savedAt).length
  return left ? { level: 3, done: 0, total: saved.ids.length, left } : null
})

// ---- esame ----
const examIso = computed(() => store.examOf(deckId.value) ?? undefined)
const examDate = computed(() => (examIso.value ? new Date(examIso.value) : null))
const examAhead = computed(() => !!store.deadlineOf(deckId.value, now.value))

// ---- indice delle carte ----
const box = ref<Box | null>(null)
const search = ref('')
const listed = computed(() => {
  const q = normalizeText(search.value)
  return scoped.value.filter((c) => {
    if (box.value !== null && boxOf(store.progressOf(deckId.value, c.id)) !== box.value) return false
    return !q || normalizeText(`${c.front} ${c.back} ${(c.tags ?? []).join(' ')} ${c.note ?? ''}`).includes(q)
  })
})
const BOX_TITLE: Record<Box, string> = { 0: 'Carte nuove', 1: 'Scomparto 1', 2: 'Scomparto 2', 3: 'Scomparto 3', 4: 'Scomparto 4', 5: 'Scomparto 5' }

function markOf(card: CardData) {
  const p = store.progressOf(deckId.value, card.id)
  const s = cardState(p, now.value)
  if (s === 'new') return { text: 'nuova', kind: 'new' }
  if (s === 'due') return { text: 'da ripassare', kind: 'due' }
  return { text: `scomparto ${boxOf(p)}`, kind: 'box' }
}

// ---- editor ----
const editorOpen = ref(false)
const editing = ref<CardData | null>(null)

function openEditor(card: CardData | null) {
  editing.value = card
  editorOpen.value = true
}

function onSave(patch: CardEditorPatch) {
  if (editing.value) {
    store.updateCard(deckId.value, editing.value.id, patch)
    show('Carta salvata')
  }
  else {
    store.addCards(deckId.value, [{ ...patch, image: patch.image ?? undefined, ref: patch.ref ?? undefined }])
    show('Carta aggiunta in fondo al mazzo')
  }
  editorOpen.value = false
}

function onDelete() {
  if (!editing.value) return
  store.deleteCard(deckId.value, editing.value.id)
  editorOpen.value = false
  show('Carta eliminata')
}

// ---- etichetta del mazzo: nome, colore, data dell'esame ----
const metaOpen = ref(false)
const metaTitle = ref('')
const metaDescription = ref('')
const metaColor = ref<DeckColor>('white')
const metaExam = ref('')
function openMeta() {
  metaTitle.value = deck.value?.title ?? ''
  metaDescription.value = deck.value?.description ?? ''
  metaColor.value = deck.value?.color ?? 'white'
  metaExam.value = toLocalInput(examIso.value)
  metaOpen.value = true
}
function saveMeta() {
  store.updateDeckMeta(deckId.value, { title: metaTitle.value, description: metaDescription.value, color: metaColor.value })
  store.setExamDate(deckId.value, metaExam.value ? new Date(metaExam.value).toISOString() : null)
  metaOpen.value = false
  show('Mazzo aggiornato')
}

// ---- esporta ----
// le immagini salvate sul telefono finiscono dentro il file esportato; nella copia restano fuori (sarebbe enorme)
async function exportFile() {
  const r = await store.exportDeck(deckId.value, { images: 'embed' })
  if (!r) return
  downloadJson(`${r.data.id}.json`, r.data)
  if (r.omitted) show(`${r.omitted} ${r.omitted === 1 ? 'immagine non trovata' : 'immagini non trovate'} su questo dispositivo`)
}
async function copyJson() {
  const r = await store.exportDeck(deckId.value, { images: 'omit' })
  if (!r) return
  const ok = await copyText(`${JSON.stringify(r.data, null, 2)}\n`)
  if (!ok) show('Non riesco a copiare: usa Esporta JSON')
  else if (r.omitted === 1) show('JSON copiato senza l\'immagine del telefono: per includerla usa Esporta JSON')
  else if (r.omitted) show(`JSON copiato senza le ${r.omitted} immagini del telefono: per includerle usa Esporta JSON`)
  else show('JSON del mazzo copiato')
}

// ---- azioni distruttive ----
function resetProgress() {
  store.resetProgress(deckId.value)
  show('Tutte le carte tornano tra le nuove')
}
function resetChanges() {
  store.resetDeckChanges(deckId.value)
  show('Modifiche locali annullate')
}
function removeDeck() {
  const title = deck.value?.title
  store.deleteDeck(deckId.value)
  show(`Mazzo "${title}" eliminato`)
  navigateTo('/')
}
</script>

<template>
  <main class="page">
    <nav class="topbar">
      <NuxtLink to="/" class="back-link"><Icon name="back" />Scrivania</NuxtLink>
      <div v-if="deck" class="topbar-actions">
        <button type="button" class="icon-btn" aria-label="Nome, colore e data dell'esame" @click="openMeta">
          <Icon name="edit" />
        </button>
      </div>
    </nav>

    <template v-if="deck">
      <header class="deck-label" :style="{ '--deck': `var(--deck-${deck.color})` }">
        <h1 class="deck-title">{{ deck.title }}</h1>
        <p v-if="deck.description" class="deck-desc">{{ deck.description }}</p>
        <p v-if="examDate" class="exam-line">
          Esame {{ countdown(examDate) }}, {{ formatExamDate(examDate) }}
        </p>
      </header>

      <div v-if="deck.tags.length" class="chips tab-colors tag-filter" role="group" aria-label="Argomenti">
        <button type="button" class="chip chip-all" :aria-pressed="tag === null" @click="tag = null">Tutte</button>
        <button
          v-for="(t, i) in deck.tags"
          :key="t"
          type="button"
          class="chip"
          :style="{ '--chip': `var(--t${i % 6})` }"
          :aria-pressed="tag === t"
          @click="tag = tag === t ? null : t"
        >
          {{ t }}
        </button>
      </div>

      <section class="section box-section" aria-labelledby="schedario-title">
        <h2 id="schedario-title" class="sr-only">Schedario</h2>
        <LeitnerBox :deck-id="deck.id" :cards="scoped" :selected="box" @select="box = $event" />
        <p class="box-legend">
          Ogni volta che sai una carta passa allo scomparto dopo; se la sbagli torna nel primo.
          Quelle col bordo rosso sono da ripassare adesso. Tocca uno scomparto per vederne le carte.
          <template v-if="examAhead">Con la data dell'esame fissata, ogni carta torna prima dell'esame.</template>
        </p>
      </section>

      <section class="study-actions">
        <NuxtLink
          v-if="toStudy > 0"
          class="btn btn-primary btn-big btn-block"
          :to="{ path: `/deck/${deck.id}/study`, query: { mode: 'srs', ...tagQuery } }"
        >
          Studia {{ toStudy }} {{ toStudy === 1 ? 'carta' : 'carte' }}
        </NuxtLink>
        <p v-else-if="stats.total" class="note">Niente da ripassare adesso. Puoi ripassare tutto o fare una simulazione.</p>
        <p v-else class="note">Il mazzo è vuoto. Aggiungi una carta o importane un gruppo.</p>

        <ul v-if="stats.total" class="modes">
          <li>
            <NuxtLink class="mode" data-kind="learn" :to="{ path: `/deck/${deck.id}/learn`, query: tagQuery }">
              <span class="mode-name">Impara a livelli</span>
              <span v-if="lessonNow" class="mode-desc">
                <template v-if="lessonNow.level === 3">Lezione in corso: mancano {{ lessonNow.left }} flashcard.</template>
                <template v-else>Lezione in corso: livello {{ lessonNow.level }}, {{ lessonNow.done }} su {{ lessonNow.total }} fatte.</template>
                Riprendi da lì.
              </span>
              <span v-else class="mode-desc">
                Scegli tra quattro risposte, poi completa le parole chiave, poi la flashcard.
                <template v-if="toLearn">{{ toLearn }} {{ toLearn === 1 ? 'carta da imparare' : 'carte da imparare' }}, {{ LESSON_SIZE }} per lezione.</template>
                <template v-else>Le hai già viste tutte: si ripassa a caso.</template>
              </span>
            </NuxtLink>
          </li>
          <li>
            <NuxtLink class="mode" data-kind="all" :to="{ path: `/deck/${deck.id}/study`, query: { mode: 'all', ...tagQuery } }">
              <span class="mode-name">Ripassa tutto</span>
              <span class="mode-desc">Le {{ stats.total }} carte mescolate</span>
            </NuxtLink>
          </li>
          <li>
            <NuxtLink v-if="stats.hard" class="mode" data-kind="hard" :to="{ path: `/deck/${deck.id}/study`, query: { mode: 'hard', ...tagQuery } }">
              <span class="mode-name">Solo le difficili</span>
              <span class="mode-desc">{{ stats.hard }} {{ stats.hard === 1 ? 'carta sbagliata o difficile' : 'carte sbagliate o difficili' }} l'ultima volta</span>
            </NuxtLink>
            <span v-else class="mode mode-off" data-kind="hard">
              <span class="mode-name">Solo le difficili</span>
              <span class="mode-desc">Qui finiscono le carte che sbagli</span>
            </span>
          </li>
          <li>
            <NuxtLink class="mode" data-kind="exam" :to="{ path: `/deck/${deck.id}/exam`, query: tagQuery }">
              <span class="mode-name">Simulazione orale</span>
              <span class="mode-desc">{{ store.state.settings.examCount }} domande estratte a caso, rispondi ad alta voce</span>
            </NuxtLink>
          </li>
        </ul>
      </section>

      <p v-if="deck.modified" class="note warn modified">
        Hai modificato questo mazzo sul dispositivo. Per salvarlo nella repo esporta il JSON e
        sostituisci <code>decks/{{ deck.id }}.json</code>.
      </p>

      <section class="section">
        <div class="list-head">
          <h2 class="section-title">Indice</h2>
          <button type="button" class="btn btn-small" @click="openEditor(null)"><Icon name="plus" />Aggiungi</button>
        </div>
        <input v-model="search" class="search" type="search" placeholder="Cerca nelle carte" aria-label="Cerca nelle carte">
        <p v-if="box !== null" class="filter-line">
          Stai vedendo: <strong>{{ BOX_TITLE[box] }}</strong>
          <button type="button" class="btn-text" @click="box = null">mostra tutte</button>
        </p>

        <ol class="index paper">
          <li v-for="card in listed" :key="card.id">
            <button type="button" class="index-row" @click="openEditor(card)">
              <span class="index-num">{{ numberOf.get(card.id) }}</span>
              <span class="index-front">{{ plainText(card.front) }}</span>
              <span class="index-mark" :data-kind="markOf(card).kind">
                <Icon v-if="card.image" name="image" class="index-image" />
                <Icon v-if="card.note" name="note" class="index-note" />
                {{ markOf(card).text }}<template v-if="!card.back.trim()">, senza risposta</template>
              </span>
            </button>
          </li>
          <li v-if="!listed.length" class="index-empty">
            {{ search || box !== null ? 'Nessuna carta qui.' : 'Nessuna carta in questo mazzo.' }}
          </li>
        </ol>
      </section>

      <SourcesPanel :deck="deck" />

      <section class="section">
        <h2 class="section-title">Il mazzo</h2>
        <div class="btn-row">
          <NuxtLink class="btn" :to="{ path: '/import', query: { deck: deck.id } }"><Icon name="import" />Importa carte qui</NuxtLink>
          <button type="button" class="btn" @click="exportFile"><Icon name="export" />Esporta JSON</button>
          <button type="button" class="btn" @click="copyJson"><Icon name="copy" />Copia JSON</button>
        </div>
        <p class="muted small origin">
          <template v-if="deck.origin === 'repo'">
            Questo mazzo arriva dalla cartella <code>decks/</code> della repo. Le modifiche fatte qui restano su questo dispositivo.
          </template>
          <template v-else>
            Questo mazzo esiste solo su questo dispositivo. Esporta il JSON e mettilo in <code>decks/</code> per averlo ovunque.
          </template>
        </p>
        <div class="btn-row">
          <ConfirmButton label="Rimetti tutte le carte tra le nuove" @confirm="resetProgress" />
          <ConfirmButton v-if="deck.origin === 'repo' && deck.modified" label="Annulla le modifiche locali" @confirm="resetChanges" />
          <ConfirmButton v-if="deck.origin === 'local'" label="Elimina mazzo" @confirm="removeDeck" />
        </div>
      </section>

      <CardEditor
        :open="editorOpen"
        :card="editing"
        :deck-tags="deck.tags"
        :sources="deck.sources"
        @save="onSave"
        @delete="onDelete"
        @close="editorOpen = false"
      />

      <BaseSheet :open="metaOpen" title="Etichetta del mazzo" @close="metaOpen = false">
        <form @submit.prevent="saveMeta">
          <label class="field">
            <span class="field-label">Nome</span>
            <input v-model="metaTitle" class="input" type="text" required>
          </label>
          <label class="field">
            <span class="field-label">Descrizione</span>
            <textarea v-model="metaDescription" class="textarea" rows="2" />
          </label>
          <fieldset class="field colors">
            <legend class="field-label">Colore del cartoncino</legend>
            <label v-for="c in DECK_COLORS" :key="c" class="swatch" :style="{ '--deck': `var(--deck-${c})` }">
              <input v-model="metaColor" class="sr-only" type="radio" name="deck-color" :value="c">
              <span class="swatch-card" aria-hidden="true" />
              <span class="swatch-name">{{ DECK_COLOR_LABELS[c] }}</span>
            </label>
          </fieldset>
          <label class="field">
            <span class="field-label">Data dell'esame</span>
            <input v-model="metaExam" class="input" type="datetime-local">
            <span class="field-hint">Facoltativa: compare sul post-it della scrivania con il conto alla rovescia.</span>
          </label>
          <button type="submit" class="btn btn-primary btn-block" :disabled="!metaTitle.trim()">Salva</button>
        </form>
      </BaseSheet>
    </template>

    <template v-else>
      <h1 class="page-title">Mazzo non trovato</h1>
      <p class="lead">Forse è stato eliminato o rinominato. Torna alla scrivania.</p>
      <p><NuxtLink to="/" class="btn btn-primary">Vai alla scrivania</NuxtLink></p>
    </template>
  </main>
</template>

<style scoped>
/* l'etichetta del mazzo: una scheda avorio, con un pezzo di nastro washi del colore del mazzo */
.deck-label {
  position: relative;
  margin-top: 8px;
  padding: 22px 18px 16px 21px;
  border-radius: 6px;
  background: var(--paper);
  color: var(--ink);
  box-shadow: var(--lift-1);
}
.deck-label::before {
  content: '';
  position: absolute;
  top: -11px;
  left: 18px;
  width: 112px;
  height: 25px;
  background:
    repeating-linear-gradient(-45deg, rgba(255, 255, 255, 0.32) 0 4px, transparent 4px 9px),
    color-mix(in srgb, var(--deck) 72%, transparent);
  box-shadow: 0 1px 1px rgba(60, 40, 10, 0.14);
  transform: rotate(-2.5deg);
  clip-path: polygon(0 8%, 5% 0, 10% 9%, 16% 1%, 22% 7%, 100% 0, 96% 24%, 100% 50%, 95% 76%, 100% 100%, 90% 92%, 84% 100%, 0 100%, 4% 72%, 0 46%, 5% 24%);
}
.deck-title {
  margin: 0;
  font-family: var(--font-print);
  font-optical-sizing: auto;
  font-weight: 650;
  font-size: 1.75rem;
  line-height: 1.12;
  letter-spacing: -0.015em;
  overflow-wrap: anywhere;
}
.deck-desc { margin: 8px 0 0; color: var(--ink-soft); }
.exam-line { margin: 8px 0 0; font-weight: 700; color: var(--pen-red); }

.tag-filter { margin: 18px -2px 0; }

.box-section { margin-top: 26px; }
/* il cartellino con le istruzioni, appoggiato accanto allo schedario */
.box-legend {
  margin: 14px 0 0;
  padding: 10px 14px;
  border-radius: 4px;
  background: var(--paper);
  color: var(--ink-soft);
  box-shadow: var(--lift-1);
  font-size: 0.9rem;
  line-height: 1.45;
}

.study-actions { display: grid; gap: 14px; margin-top: 26px; }

.modes { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.mode {
  --strip: var(--mild-blue);
  display: grid;
  gap: 1px;
  padding: 12px 14px 12px 22px;
  border-radius: 2px 6px 6px 2px;
  background:
    linear-gradient(90deg, var(--strip) 0 9px, transparent 9px),
    var(--paper);
  color: var(--ink);
  box-shadow: var(--lift-1);
  text-decoration: none;
}
.mode[data-kind='learn'] { --strip: var(--mild-green); }
.mode[data-kind='hard'] { --strip: var(--mild-pink); }
.mode[data-kind='exam'] { --strip: var(--mild-yellow); }
a.mode:active { transform: translateY(1px); }
.mode-name { font-weight: 700; }
.mode-desc { font-size: 0.9rem; color: var(--ink-soft); }
/* non si tocca ancora: piatta, senza ombra, ma la scritta si legge */
.mode-off { opacity: 0.85; box-shadow: none; }

.modified { margin-top: 22px; }

.list-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.list-head .section-title { margin: 0; }
.btn-small { min-height: 40px; padding: 6px 14px; }

.filter-line { margin: 10px 0 0; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

/* l'indice: un foglio avorio, le voci separate da file di puntini */
.index {
  list-style: none;
  margin: 14px 0 0;
  padding: 4px 0;
}
.index li + li { border-top: 2px dotted color-mix(in srgb, var(--dot) 85%, transparent); }
.index-row {
  display: grid;
  grid-template-columns: 2.4rem 1fr auto;
  align-items: baseline;
  gap: 10px;
  width: 100%;
  padding: 11px 14px 11px 0;
  border: 0;
  background: none;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.index-row:hover { background: color-mix(in srgb, var(--paper-edge) 35%, transparent); }
.index-num {
  padding-right: 6px;
  text-align: right;
  font-size: 0.85rem;
  font-weight: 650;
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.index-front {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-family: var(--font-print);
  line-height: 1.35;
}
.index-mark {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.8rem;
  font-weight: 650;
  color: var(--ink-faint);
  white-space: nowrap;
}
.index-mark[data-kind='due'] { color: var(--pen-red); }
.index-mark[data-kind='box'] { color: var(--pen); }
.index-note { width: 15px; height: 15px; color: #b38d00; }
.index-image { width: 15px; height: 15px; color: var(--pen); }
.index-empty { padding: 16px; color: var(--ink-faint); }

.origin { margin: 14px 0; }
.origin code { font-family: var(--font-code); font-size: 0.88em; }

.colors { border: 0; padding: 0; margin: 0 0 16px; display: flex; flex-wrap: wrap; gap: 10px; }
.colors legend { width: 100%; margin-bottom: 8px; }
.swatch { display: grid; justify-items: center; gap: 4px; cursor: pointer; font-size: 0.8rem; }
/* i colori sono bollini adesivi, come quello stampato sulle schede */
.swatch-card {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--deck) 60%, #fff), var(--deck) 62%);
  box-shadow: 0 1px 2px rgba(40, 30, 15, 0.35);
}
.swatch input:checked + .swatch-card { outline: 3px solid var(--pen); outline-offset: 2px; }
.swatch input:focus-visible + .swatch-card { outline: 3px solid var(--pen); outline-offset: 2px; }
</style>
