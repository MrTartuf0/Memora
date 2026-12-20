<script setup lang="ts">
const route = useRoute()
const store = useMemora()
const { show } = useToast()

useHead({ title: 'Importa carte – Memora' })

const text = ref('')
const fileName = ref('')
const parsed = computed(() => parseImport(text.value))
const looksLikeBackup = computed(() => /"app"\s*:\s*"memora"/.test(text.value.slice(0, 400)))

const presetDeck = typeof route.query.deck === 'string' && store.getDeck(route.query.deck) ? route.query.deck : ''
const target = ref<'new' | 'existing'>(presetDeck ? 'existing' : 'new')
const existingId = ref(presetDeck || store.decks.value[0]?.id || '')
const title = ref('')
const titleTouched = ref(false)
const skipDuplicates = ref(true)

// nome proposto: titolo nel file, altrimenti nome del file
watch([parsed, fileName], () => {
  if (titleTouched.value) return
  title.value = parsed.value.title || fileName.value.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim()
}, { immediate: true })

async function onFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    text.value = await readFileText(file)
    fileName.value = file.name
  }
  catch {
    show('Non riesco a leggere questo file')
  }
  input.value = ''
}

const preview = computed(() => parsed.value.cards.slice(0, 5))
const withImage = computed(() => parsed.value.cards.filter(c => c.image).length)
const importing = ref(false)
const canImport = computed(() => parsed.value.cards.length > 0
  && (target.value === 'existing' ? !!existingId.value : !!title.value.trim()))

async function doImport() {
  if (!canImport.value || importing.value) return
  importing.value = true
  const { cards, failed } = await materializeImages(parsed.value.cards)
  importing.value = false
  if (failed) show(`${failed} ${failed === 1 ? 'immagine non salvata' : 'immagini non salvate'}: spazio pieno o navigazione privata`)
  if (target.value === 'new') {
    const id = store.createDeck({ title: title.value, description: parsed.value.description, sources: parsed.value.sources, cards })
    show(`Mazzo creato con ${cards.length} carte`)
    navigateTo(`/deck/${id}`)
    return
  }
  const { added, skipped } = store.addCards(existingId.value, cards, { skipDuplicates: skipDuplicates.value })
  show(skipped ? `Aggiunte ${added} carte, ${skipped} erano già nel mazzo` : `Aggiunte ${added} carte`)
  navigateTo(`/deck/${existingId.value}`)
}

const EXAMPLES = [
  {
    name: 'Domande in grassetto',
    sample: '1. **Cos\'è la ShimCache?**\n    Serve a migliorare la compatibilità delle applicazioni...\n\n2. **Chi è il DEFR?**\n    Il Digital Evidence First Responder...',
  },
  {
    name: 'Markdown con titoli',
    sample: '## Cos\'è il Prefetch?\nFunzione di Windows che accelera l\'avvio delle app.\n\n## Dove si trova?\n`C:\\Windows\\Prefetch`',
  },
  {
    name: 'Righe D: e R:',
    sample: 'D: Cos\'è un PID?\nR: Il numero che identifica un processo.',
  },
  {
    name: 'JSON (anche da un LLM)',
    sample: '[\n  { "front": "Domanda", "back": "Risposta", "tags": ["argomento"] }\n]',
  },
  {
    name: 'Anki, Quizlet, fogli di calcolo',
    sample: 'Domanda<TAB>Risposta<TAB>tag',
  },
]
</script>

<template>
  <main class="page">
    <nav class="topbar">
      <NuxtLink :to="presetDeck ? `/deck/${presetDeck}` : '/'" class="back-link"><Icon name="back" />{{ presetDeck ? 'Schedario' : 'Scrivania' }}</NuxtLink>
    </nav>

    <h1 class="page-title">Importa carte</h1>
    <p class="lead">Incolla le domande con le risposte o carica un file. Il formato lo riconosco da solo.</p>

    <div class="field paste paper">
      <label class="field-label" for="import-text">Incolla qui</label>
      <textarea
        id="import-text"
        v-model="text"
        class="textarea code"
        rows="10"
        spellcheck="false"
        placeholder="1. **Domanda?**&#10;    Risposta...&#10;&#10;2. **Altra domanda?**&#10;    Risposta..."
      />
      <div class="paste-tools">
        <label class="btn file-btn">
          <Icon name="import" />
          Carica un file
          <input type="file" accept=".json,.md,.markdown,.txt,.tsv,.csv,text/*,application/json" class="sr-only" @change="onFile">
        </label>
        <button v-if="text" type="button" class="btn-text" @click="text = ''; fileName = ''">Svuota</button>
      </div>
      <span v-if="fileName" class="field-hint file-name">File: {{ fileName }}</span>
    </div>

    <p v-if="looksLikeBackup" class="note warn">
      Questo è un backup di Memora: si ripristina dalle <NuxtLink to="/settings">impostazioni</NuxtLink>.
    </p>

    <section v-else-if="text.trim()" class="result">
      <p v-if="!parsed.cards.length" class="note warn">
        Non trovo nessuna carta in questo testo. Guarda gli esempi qui sotto per i formati che riconosco.
      </p>
      <template v-else>
        <p class="found">
          <strong>{{ parsed.cards.length }} {{ parsed.cards.length === 1 ? 'carta trovata' : 'carte trovate' }}</strong>
          <span class="muted">{{ parsed.formatLabel }}</span>
        </p>
        <p v-if="withImage" class="note">
          {{ withImage }} {{ withImage === 1 ? 'carta ha' : 'carte hanno' }} un'immagine: le salvo su questo dispositivo insieme alle carte.
        </p>
        <p v-if="parsed.emptyBacks" class="note">
          {{ parsed.emptyBacks }} {{ parsed.emptyBacks === 1 ? 'carta non ha' : 'carte non hanno' }} la risposta: le importo lo stesso e le completi dopo.
        </p>

        <ol class="preview">
          <li v-for="(c, i) in preview" :key="i" class="pv-card">
            <p class="pv-front">{{ plainText(c.front) }}</p>
            <p v-if="c.back.trim()" class="pv-back">{{ plainText(c.back) }}</p>
            <p v-else class="pv-back pv-missing">Senza risposta</p>
          </li>
          <li v-if="parsed.cards.length > preview.length" class="pv-more">
            e altre {{ parsed.cards.length - preview.length }}
          </li>
        </ol>

        <div class="target paper" role="radiogroup" aria-labelledby="target-label">
          <p id="target-label" class="field-label target-label">Dove le metto?</p>
          <label class="radio">
            <input v-model="target" type="radio" value="new">
            <span>In un nuovo mazzo</span>
          </label>
          <label v-if="target === 'new'" class="field nested">
            <span class="sr-only">Nome del nuovo mazzo</span>
            <input v-model="title" class="input" type="text" placeholder="Nome del mazzo" @input="titleTouched = true">
          </label>
          <label class="radio" :class="{ disabled: !store.decks.value.length }">
            <input v-model="target" type="radio" value="existing" :disabled="!store.decks.value.length">
            <span>In un mazzo che esiste già</span>
          </label>
          <template v-if="target === 'existing'">
            <label class="field nested">
              <span class="sr-only">Mazzo</span>
              <select v-model="existingId" class="select">
                <option v-for="d in store.decks.value" :key="d.id" :value="d.id">{{ d.title }}</option>
              </select>
            </label>
            <label class="check nested">
              <input v-model="skipDuplicates" type="checkbox">
              <span>Salta le domande che sono già nel mazzo</span>
            </label>
          </template>
        </div>

        <button type="button" class="btn btn-primary btn-big btn-block" :disabled="!canImport || importing" @click="doImport">
          <template v-if="importing">Salvo le immagini…</template>
          <template v-else>Importa {{ parsed.cards.length }} {{ parsed.cards.length === 1 ? 'carta' : 'carte' }}</template>
        </button>
      </template>
    </section>

    <details class="formats paper">
      <summary>Quali formati riconosco</summary>
      <div v-for="ex in EXAMPLES" :key="ex.name" class="format">
        <p class="format-name">{{ ex.name }}</p>
        <pre>{{ ex.sample }}</pre>
      </div>
      <p class="small">
        Per far creare le carte a un LLM chiedigli un JSON come quello sopra, oppure collegalo al server MCP del progetto:
        scrive i mazzi direttamente nella cartella <code>decks/</code>.
      </p>
    </details>
  </main>
</template>

<style scoped>
.paste { margin-top: 22px; padding: 16px; }
.paste-tools { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.file-btn { cursor: pointer; }
.file-name { color: var(--ink-soft); }

.result { display: grid; gap: 16px; margin-top: 18px; }
.found { display: grid; gap: 2px; margin: 0; text-shadow: var(--desk-text-shadow); }
.found strong { font-size: 1.15rem; }
.found .muted { color: var(--desk-ink-soft); font-weight: 600; }

/* l'anteprima: le prime schede, una sull'altra */
.preview { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.pv-card {
  padding: 10px 14px 12px 21px;
  border-radius: 2px 6px 6px 2px;
  background:
    linear-gradient(90deg, var(--mild-blue) 0 7px, transparent 7px),
    var(--paper);
  color: var(--ink);
  box-shadow: var(--lift-1);
}
.pv-front { margin: 0; font-family: var(--font-print); font-weight: 650; line-height: 1.35; }
.pv-back {
  margin: 4px 0 0;
  color: var(--ink-soft);
  font-family: var(--font-print);
  font-size: 0.95rem;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.pv-missing { color: var(--pen-red-text); font-style: italic; }
.pv-more { padding: 4px 2px; color: var(--desk-ink); font-weight: 600; text-shadow: var(--desk-text-shadow); }

.target {
  margin: 0;
  padding: 14px 16px;
  border: 0;
}
.target-label { margin: 0 0 4px; }
.radio, .check { display: flex; align-items: center; gap: 10px; min-height: 44px; cursor: pointer; }
.radio input, .check input { width: 20px; height: 20px; accent-color: var(--pen); }
.radio.disabled { opacity: 0.5; }
.nested { margin: 0 0 8px 30px; }

.formats { margin-top: 34px; padding: 14px 16px; }
.formats summary { font-weight: 700; cursor: pointer; min-height: 32px; }
.format-name { margin: 14px 0 4px; font-weight: 650; }
.formats pre {
  margin: 0;
  padding: 10px 12px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--paper-edge) 45%, transparent);
  font-family: var(--font-code);
  font-size: 0.82rem;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.formats code { font-family: var(--font-code); }
</style>
