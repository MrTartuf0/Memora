<script setup lang="ts">
const store = useMemora()
const { show } = useToast()

useHead({ title: 'Impostazioni – Memora' })

const newPerSession = ref(store.state.settings.newPerSession)
const examCount = ref(store.state.settings.examCount)

watch(newPerSession, v => store.updateSettings({ newPerSession: v }))
watch(examCount, v => store.updateSettings({ examCount: v }))

function exportBackup() {
  const date = new Date().toISOString().slice(0, 10)
  downloadJson(`memora-backup-${date}.json`, store.exportBackup())
  show('Backup scaricato')
}

async function importBackup(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    const data = JSON.parse(await readFileText(file))
    if (store.importBackup(data)) {
      newPerSession.value = store.state.settings.newPerSession
      examCount.value = store.state.settings.examCount
      show('Backup ripristinato')
    }
    else {
      show('Questo file non è un backup di Memora')
    }
  }
  catch {
    show('Non riesco a leggere questo file')
  }
}

function clearAll() {
  store.clearAll()
  newPerSession.value = store.state.settings.newPerSession
  examCount.value = store.state.settings.examCount
  show('Dati del dispositivo cancellati')
}

const repoCount = computed(() => store.decks.value.filter(d => d.origin === 'repo').length)
</script>

<template>
  <main class="page">
    <nav class="topbar">
      <NuxtLink to="/" class="back-link"><Icon name="back" />Mazzi</NuxtLink>
    </nav>

    <h1 class="page-title">Impostazioni</h1>

    <section class="section panel">
      <h2 class="section-title">Studio</h2>
      <label class="field">
        <span class="field-label">Carte nuove per sessione</span>
        <input v-model.number="newPerSession" class="input" type="number" inputmode="numeric" min="1" max="999">
        <span class="field-hint">Quante carte mai viste entrano in "Studia", oltre a quelle da ripassare.</span>
      </label>
      <label class="field">
        <span class="field-label">Domande nella simulazione orale</span>
        <input v-model.number="examCount" class="input" type="number" inputmode="numeric" min="1" max="30">
      </label>
    </section>

    <section class="section panel">
      <h2 class="section-title">Backup</h2>
      <p class="small">
        I progressi, i mazzi creati qui e le modifiche alle carte sono salvati solo in questo browser.
        Con un backup li porti dal telefono al computer, o li recuperi se cancelli i dati del browser.
      </p>
      <div class="btn-row">
        <button type="button" class="btn" @click="exportBackup"><Icon name="export" />Scarica backup</button>
        <label class="btn file-btn">
          <Icon name="import" />
          Ripristina backup
          <input type="file" accept=".json,application/json" class="sr-only" @change="importBackup">
        </label>
      </div>
      <p class="small hint">Ripristinare sostituisce i dati di questo dispositivo con quelli del file.</p>
    </section>

    <section class="section panel">
      <h2 class="section-title">Mazzi della repo</h2>
      <p class="small">
        {{ repoCount }} {{ repoCount === 1 ? 'mazzo arriva' : 'mazzi arrivano' }} dalla cartella <code>decks/</code> del progetto e si
        aggiornano a ogni pubblicazione su Netlify. Per farli creare a un LLM collegalo al server MCP
        (istruzioni nel README del progetto).
      </p>
    </section>

    <section class="section">
      <ConfirmButton label="Cancella tutti i dati di questo dispositivo" confirm-label="Tocca di nuovo: progressi e mazzi locali spariscono" @confirm="clearAll" />
    </section>
  </main>
</template>

<style scoped>
.panel {
  padding: 16px;
  border-radius: 14px;
  background: color-mix(in srgb, var(--paper) 62%, transparent);
  color: var(--text);
}
.panel .field-hint { color: var(--text-soft); }
.panel p { margin: 0 0 12px; }
.panel code { font-family: var(--font-code); font-size: 0.9em; }
.file-btn { cursor: pointer; }
.hint { margin: 12px 0 0 !important; color: var(--text-soft); }
</style>
