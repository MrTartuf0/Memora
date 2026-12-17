<script setup lang="ts">
import type { CardData, CardState } from '~/utils/types'

const route = useRoute()
const store = useMemora()
const { show } = useToast()

const deckId = computed(() => String(route.params.id))
const deck = computed(() => store.getDeck(deckId.value))

useHead(() => ({ title: deck.value ? `${deck.value.title} – Memora` : 'Memora' }))

// ---- filtro per tag ----
const tag = ref<string | null>(typeof route.query.tag === 'string' ? route.query.tag : null)
watch(tag, (t) => {
  navigateTo({ query: { ...route.query, tag: t ?? undefined } }, { replace: true })
})
const scoped = computed<CardData[]>(() => {
  const cards = deck.value?.cards ?? []
  return tag.value ? cards.filter(c => c.tags?.includes(tag.value!)) : cards
})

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
const tagQuery = computed(() => (tag.value ? { tag: tag.value } : {}))

// ---- elenco carte ----
const search = ref('')
const listed = computed(() => {
  const q = normalizeText(search.value)
  if (!q) return scoped.value
  return scoped.value.filter(c => normalizeText(`${c.front} ${c.back} ${(c.tags ?? []).join(' ')}`).includes(q))
})
const STATE_LABEL: Record<CardState, string> = {
  new: 'mai vista',
  due: 'da ripassare',
  learning: 'in corso',
  learned: 'imparata',
}

// ---- editor ----
const editorOpen = ref(false)
const editing = ref<CardData | null>(null)

function openEditor(card: CardData | null) {
  editing.value = card
  editorOpen.value = true
}

function onSave(patch: { front: string, back: string, tags: string[], source: string }) {
  if (editing.value) {
    store.updateCard(deckId.value, editing.value.id, patch)
    show('Carta salvata')
  }
  else {
    store.addCards(deckId.value, [patch])
    show('Carta aggiunta')
  }
  editorOpen.value = false
}

function onDelete() {
  if (!editing.value) return
  store.deleteCard(deckId.value, editing.value.id)
  editorOpen.value = false
  show('Carta eliminata')
}

// ---- nome e descrizione ----
const metaOpen = ref(false)
const metaTitle = ref('')
const metaDescription = ref('')
function openMeta() {
  metaTitle.value = deck.value?.title ?? ''
  metaDescription.value = deck.value?.description ?? ''
  metaOpen.value = true
}
function saveMeta() {
  store.updateDeckMeta(deckId.value, { title: metaTitle.value, description: metaDescription.value })
  metaOpen.value = false
  show('Mazzo aggiornato')
}

// ---- esporta ----
function exportFile() {
  const data = store.exportDeck(deckId.value)
  if (!data) return
  downloadJson(`${data.id}.json`, data)
}
async function copyJson() {
  const data = store.exportDeck(deckId.value)
  if (!data) return
  const ok = await copyText(`${JSON.stringify(data, null, 2)}\n`)
  show(ok ? 'JSON del mazzo copiato' : 'Non riesco a copiare: usa "Esporta JSON"')
}

// ---- azioni distruttive ----
function resetProgress() {
  store.resetProgress(deckId.value)
  show('Progressi azzerati')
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
      <NuxtLink to="/" class="back-link"><Icon name="back" />Mazzi</NuxtLink>
      <div v-if="deck" class="topbar-actions">
        <button type="button" class="icon-btn" aria-label="Rinomina il mazzo" @click="openMeta">
          <Icon name="edit" />
        </button>
      </div>
    </nav>

    <template v-if="deck">
      <h1 class="page-title">{{ deck.title }}</h1>
      <p v-if="deck.description" class="lead">{{ deck.description }}</p>

      <p class="counts" aria-label="Stato delle carte">
        <span><strong class="num">{{ stats.due }}</strong> da ripassare</span>
        <span><strong class="num">{{ stats.new }}</strong> mai viste</span>
        <span v-if="stats.learning"><strong class="num">{{ stats.learning }}</strong> in corso</span>
        <span><strong class="num">{{ stats.learned }}</strong> imparate</span>
      </p>

      <div v-if="deck.tags.length" class="chips tag-filter" role="group" aria-label="Filtra per argomento">
        <button type="button" class="chip" :aria-pressed="tag === null" @click="tag = null">Tutte</button>
        <button v-for="t in deck.tags" :key="t" type="button" class="chip" :aria-pressed="tag === t" @click="tag = tag === t ? null : t">
          {{ t }}
        </button>
      </div>

      <section class="study-actions">
        <NuxtLink
          v-if="toStudy > 0"
          class="btn btn-primary btn-big btn-block"
          :to="{ path: `/deck/${deck.id}/study`, query: { mode: 'srs', ...tagQuery } }"
        >
          Studia <span class="num">{{ toStudy }}</span> {{ toStudy === 1 ? 'carta' : 'carte' }}
        </NuxtLink>
        <p v-else-if="stats.total" class="note">Niente da ripassare adesso. Puoi ripassare tutto o fare una simulazione.</p>
        <p v-else class="note">Il mazzo è vuoto. Aggiungi una carta o importane un gruppo.</p>

        <ul v-if="stats.total" class="modes">
          <li>
            <NuxtLink class="mode" :to="{ path: `/deck/${deck.id}/study`, query: { mode: 'all', ...tagQuery } }">
              <span class="mode-name">Ripassa tutto</span>
              <span class="mode-desc">Tutte le {{ stats.total }} carte in ordine casuale</span>
            </NuxtLink>
          </li>
          <li>
            <NuxtLink
              v-if="stats.hard"
              class="mode"
              :to="{ path: `/deck/${deck.id}/study`, query: { mode: 'hard', ...tagQuery } }"
            >
              <span class="mode-name">Solo le difficili</span>
              <span class="mode-desc">{{ stats.hard }} {{ stats.hard === 1 ? 'carta sbagliata o difficile' : 'carte sbagliate o difficili' }} l'ultima volta</span>
            </NuxtLink>
            <span v-else class="mode mode-off">
              <span class="mode-name">Solo le difficili</span>
              <span class="mode-desc">Qui finiscono le carte che sbagli o trovi difficili</span>
            </span>
          </li>
          <li>
            <NuxtLink class="mode" :to="{ path: `/deck/${deck.id}/exam`, query: tagQuery }">
              <span class="mode-name">Simulazione orale</span>
              <span class="mode-desc">{{ store.state.settings.examCount }} domande a caso, rispondi ad alta voce</span>
            </NuxtLink>
          </li>
        </ul>
      </section>

      <p v-if="deck.modified" class="note warn">
        Hai modificato questo mazzo sul dispositivo. Per salvare le modifiche nella repo esporta il JSON e
        sostituisci <code>decks/{{ deck.id }}.json</code>.
      </p>

      <section class="section">
        <div class="list-head">
          <h2 class="section-title">Carte</h2>
          <button type="button" class="btn" @click="openEditor(null)"><Icon name="plus" />Aggiungi</button>
        </div>
        <input v-model="search" class="search" type="search" placeholder="Cerca nelle carte" aria-label="Cerca nelle carte">

        <ol class="card-list paper">
          <li v-for="card in listed" :key="card.id">
            <button type="button" class="card-row" @click="openEditor(card)">
              <span class="card-front">{{ plainText(card.front) }}</span>
              <span class="card-state" :data-state="stateOf(card)">
                {{ STATE_LABEL[stateOf(card)] }}<template v-if="!card.back.trim()">, senza risposta</template>
              </span>
            </button>
          </li>
          <li v-if="!listed.length" class="card-empty">
            {{ search ? 'Nessuna carta contiene questo testo.' : 'Nessuna carta in questo mazzo.' }}
          </li>
        </ol>
      </section>

      <section class="section">
        <h2 class="section-title">Mazzo</h2>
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
        <div class="btn-row danger">
          <ConfirmButton label="Azzera i progressi" @confirm="resetProgress" />
          <ConfirmButton v-if="deck.origin === 'repo' && deck.modified" label="Annulla le modifiche locali" @confirm="resetChanges" />
          <ConfirmButton v-if="deck.origin === 'local'" label="Elimina mazzo" @confirm="removeDeck" />
        </div>
      </section>

      <CardEditor
        :open="editorOpen"
        :card="editing"
        :deck-tags="deck.tags"
        @save="onSave"
        @delete="onDelete"
        @close="editorOpen = false"
      />

      <BaseSheet :open="metaOpen" title="Nome del mazzo" @close="metaOpen = false">
        <form @submit.prevent="saveMeta">
          <label class="field">
            <span class="field-label">Nome</span>
            <input v-model="metaTitle" class="input" type="text" required>
          </label>
          <label class="field">
            <span class="field-label">Descrizione</span>
            <textarea v-model="metaDescription" class="textarea" rows="3" />
          </label>
          <button type="submit" class="btn btn-primary btn-block" :disabled="!metaTitle.trim()">Salva</button>
        </form>
      </BaseSheet>
    </template>

    <template v-else>
      <h1 class="page-title">Mazzo non trovato</h1>
      <p class="lead">Forse è stato eliminato o rinominato. Torna all'elenco dei mazzi.</p>
      <p><NuxtLink to="/" class="btn btn-primary">Vai ai mazzi</NuxtLink></p>
    </template>
  </main>
</template>

<style scoped>
.counts {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
  margin: 14px 0 12px;
  color: var(--desk-text-soft);
}
.counts strong { color: var(--desk-text); font-size: 1.125rem; }

.tag-filter { margin: 4px 0 6px; }

.study-actions { margin-top: 14px; display: grid; gap: 14px; }

.modes {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 2px;
  border-radius: 12px;
  overflow: hidden;
}
.mode {
  display: grid;
  gap: 2px;
  padding: 12px 14px;
  background: color-mix(in srgb, var(--paper) 62%, transparent);
  color: var(--text);
  text-decoration: none;
}
a.mode:hover { background: var(--paper); }
.mode-name { font-weight: 700; }
.mode-desc { font-size: 0.9rem; color: var(--text-soft); }
.mode-off { opacity: 0.65; }

.list-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
.list-head .section-title { margin: 0; }

.card-list {
  list-style: none;
  margin: 12px 0 0;
  padding: 4px 0;
}
.card-list li + li { border-top: 1px solid var(--rule); }
.card-row {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: baseline;
  gap: 12px;
  width: 100%;
  padding: 12px 16px;
  border: 0;
  background: none;
  color: var(--text);
  text-align: left;
  cursor: pointer;
}
.card-row:hover { background: var(--paper-soft); }
.card-front {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  line-height: 1.4;
}
.card-state { font-size: 0.8rem; font-weight: 650; color: var(--text-faint); white-space: nowrap; }
.card-state[data-state='due'] { color: var(--red); }
.card-state[data-state='learned'] { color: var(--ink); }
.card-empty { padding: 16px; color: var(--text-faint); }

.origin { margin: 12px 0; }
.origin code, .note code { font-family: var(--font-code); font-size: 0.9em; }
.danger { margin-top: 8px; }
</style>
