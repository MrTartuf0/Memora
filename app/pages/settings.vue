<script setup lang="ts">
import type { ThemePref } from '~/composables/useTheme'

const store = useMemora()
const { show } = useToast()
const theme = useTheme()

const THEMES: { value: ThemePref, label: string }[] = [
  { value: 'auto', label: 'Automatico' },
  { value: 'light', label: 'Chiaro' },
  { value: 'dark', label: 'Scuro' },
]

useHead({ title: 'Impostazioni – Memora' })

const newPerSession = ref(store.state.settings.newPerSession)
const examCount = ref(store.state.settings.examCount)
const redSheet = computed({
  get: () => store.state.settings.redSheet,
  set: (v: boolean) => store.updateSettings({ redSheet: v }),
})
const effects = computed({
  get: () => store.state.settings.effects,
  set: (v: boolean) => store.updateSettings({ effects: v }),
})
const haptics = computed({
  get: () => store.state.settings.haptics,
  set: (v: boolean) => store.updateSettings({ haptics: v }),
})
const motionAnyway = computed({
  get: () => store.state.settings.motionAnyway,
  set: (v: boolean) => store.updateSettings({ motionAnyway: v }),
})
// il dispositivo chiede di ridurre il movimento: lo dico qui, con la possibilità di avere i coriandoli lo stesso
const reducedMotion = ref(false)
onMounted(() => {
  const media = matchMedia('(prefers-reduced-motion: reduce)')
  reducedMotion.value = media.matches
  media.addEventListener?.('change', (e) => { reducedMotion.value = e.matches })
})
const sounds = computed({
  get: () => store.state.settings.sounds,
  set: (v: boolean) => store.updateSettings({ sounds: v }),
})

// la voce del professore nella simulazione orale
const voice = useVoice()
const professor = computed({
  get: () => store.state.settings.professor,
  set: (v: boolean) => store.updateSettings({ professor: v }),
})
const voiceURI = computed({
  get: () => store.state.settings.voiceURI,
  set: (v: string) => store.updateSettings({ voiceURI: v }),
})
function tryVoice() {
  voice.speak('Buongiorno. Prima domanda. Mi parli del ciclo di Deming.')
}
onBeforeUnmount(() => voice.stop())

watch(newPerSession, v => store.updateSettings({ newPerSession: v }))
watch(examCount, v => store.updateSettings({ examCount: v }))

async function exportBackup() {
  const date = new Date().toISOString().slice(0, 10)
  downloadJson(`memora-backup-${date}.json`, await store.exportBackup())
  show('Backup scaricato')
}

async function importBackup(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    const data = JSON.parse(await readFileText(file))
    if (await store.importBackup(data)) {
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
      <NuxtLink to="/" class="back-link"><Icon name="back" />Scrivania</NuxtLink>
    </nav>

    <h1 class="page-title">Impostazioni</h1>

    <section class="section panel">
      <h2 id="aspetto" class="section-title">Aspetto</h2>
      <div class="themes" role="radiogroup" aria-labelledby="aspetto">
        <label v-for="t in THEMES" :key="t.value" class="theme">
          <input
            class="sr-only"
            type="radio"
            name="theme"
            :value="t.value"
            :checked="theme.pref.value === t.value"
            @change="theme.set(t.value)"
          >
          <span class="theme-preview" :data-preview="t.value" aria-hidden="true"><span /></span>
          <span class="theme-name">{{ t.label }}</span>
        </label>
      </div>
      <p class="field-hint theme-hint">Chiaro è il tavolo alla luce del giorno, Scuro lo stesso tavolo la sera sotto la lampada. Automatico segue il telefono.</p>
    </section>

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
      <label class="check">
        <input v-model="professor" type="checkbox" :disabled="!voice.supported">
        <span>
          <strong>Il professore legge le domande</strong>
          <span class="field-hint">
            <template v-if="voice.supported">Nella simulazione orale la domanda arriva a voce, come all'esame, e il cronometro parte quando ha finito. Usa la sintesi vocale del dispositivo.</template>
            <template v-else>Questo browser non ha la sintesi vocale.</template>
          </span>
        </span>
      </label>
      <div v-if="voice.supported && professor" class="field voice-field">
        <label class="field-label" for="voice-pick">Voce del professore</label>
        <div class="voice-row">
          <select id="voice-pick" v-model="voiceURI" class="select">
            <option value="">Automatica</option>
            <option v-for="v in voice.voices.value" :key="v.voiceURI" :value="v.voiceURI">{{ v.name }}{{ v.localService ? '' : ' (online)' }}</option>
          </select>
          <button type="button" class="btn" @click="tryVoice"><Icon name="speaker" />Prova</button>
        </div>
        <span class="field-hint">
          <template v-if="!voice.voices.value.length">Non trovo voci italiane su questo dispositivo. </template>
          Le voci sono in ordine, dalla più naturale. Se suonano robotiche, scaricane una migliore (è gratis):
          su iPhone e Mac da Impostazioni › Accessibilità › Contenuto letto ad alta voce › Voci › Italiano, scegliendo una voce «Premium» o «Migliorata»;
          su Android da Impostazioni › Sintesi vocale. Su Chrome per computer c'è anche «Google italiano».
        </span>
      </div>
      <label class="check">
        <input v-model="redSheet" type="checkbox">
        <span>
          <strong>Foglio rosso sulle risposte</strong>
          <span class="field-hint">
            Le parole chiave sono scritte in rosso e un foglio rosso trasparente le nasconde: prima provi a ricordarle,
            poi ogni tocco sul foglio ne scopre una (anche proprio quella che tocchi). Scopri tutto, o un colpo di lato, toglie il foglio.
          </span>
        </span>
      </label>
    </section>

    <section class="section panel">
      <h2 class="section-title">Dopo ogni voto</h2>
      <label class="check">
        <input v-model="effects" type="checkbox">
        <span>
          <strong>Segni e coriandoli</strong>
          <span class="field-hint">
            Sulla carta compare un segno a penna rossa: fiore per Facile, cerchio per Bene, triangolo per Difficile, croce per Di nuovo.
            Le risposte giuste lanciano coriandoli, che piovono ogni 5 giuste di fila e a fine pila.
          </span>
        </span>
      </label>
      <label v-if="reducedMotion" class="check">
        <input v-model="motionAnyway" type="checkbox" :disabled="!effects">
        <span>
          <strong>Coriandoli anche con «Riduci movimento»</strong>
          <span class="field-hint">
            Il dispositivo chiede di ridurre il movimento, quindi i coriandoli non partono e restano solo i segni sulla carta.
            Accendili qui se li vuoi lo stesso: le altre animazioni restano ridotte.
          </span>
        </span>
      </label>
      <label class="check">
        <input v-model="haptics" type="checkbox">
        <span>
          <strong>Vibrazione</strong>
          <span class="field-hint">Un colpetto per le risposte giuste, due per Di nuovo. Funziona sui telefoni Android.</span>
        </span>
      </label>
      <label class="check">
        <input v-model="sounds" type="checkbox">
        <span>
          <strong>Suoni</strong>
          <span class="field-hint">Due note per le risposte giuste, una più bassa per gli errori. Spenti finché non li accendi.</span>
        </span>
      </label>
    </section>

    <section class="section panel">
      <h2 class="section-title">Backup</h2>
      <p class="small">
        I progressi, i mazzi creati qui, le modifiche alle carte e le immagini sono salvati solo in questo browser.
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
  padding: 18px 18px 20px;
  border-radius: 3px;
  background: var(--paper);
  color: var(--ink);
  box-shadow: var(--lift-1);
}
.panel .field-hint { color: var(--ink-soft); }
.panel p { margin: 0 0 14px; }
.panel code { font-family: var(--font-code); font-size: 0.9em; }
.file-btn { cursor: pointer; }
.check { display: flex; align-items: flex-start; gap: 12px; margin-top: 4px; cursor: pointer; }
.check input { flex: none; width: 22px; height: 22px; margin-top: 1px; accent-color: var(--pen); }
.check .field-hint { display: block; margin-top: 4px; }
.check + .check { margin-top: 18px; }
.field + .check { margin-top: 18px; }
.voice-field { margin-top: 14px; }
.voice-row { display: grid; grid-template-columns: 1fr auto; gap: 8px; }
.hint { margin: 14px 0 0 !important; color: var(--ink-soft); }

/* tre anteprime del tavolo: il legno e la sua luce come appaiono davvero */
.themes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.theme { display: grid; justify-items: center; gap: 6px; cursor: pointer; }
.theme-preview {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 4 / 3;
  border-radius: 6px;
  background:
    linear-gradient(118deg, rgba(255, 247, 226, 0.6), rgba(255, 236, 200, 0) 60%),
    url('/wood-light.webp') 0 0 / 220px;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.1);
  overflow: hidden;
}
.theme-preview[data-preview='dark'] {
  background:
    radial-gradient(ellipse 80% 70% at 50% 30%, rgba(255, 196, 120, 0.25), transparent 70%),
    radial-gradient(ellipse 120% 100% at 50% 30%, transparent 40%, rgba(10, 6, 3, 0.7) 100%),
    url('/wood-dark.webp') 0 0 / 220px;
}
.theme-preview[data-preview='auto'] {
  background:
    linear-gradient(135deg, transparent 50%, rgba(10, 6, 3, 0.25) 50%),
    linear-gradient(135deg, transparent 50%, transparent 50%),
    url('/wood-light.webp') 0 0 / 220px;
}
.theme-preview[data-preview='auto']::after {
  content: '';
  position: absolute;
  inset: 0;
  background: url('/wood-dark.webp') 0 0 / 220px;
  clip-path: polygon(100% 0, 100% 100%, 0 100%);
}
.theme-preview > span {
  position: absolute;
  z-index: 1;
  left: 22%;
  right: 22%;
  top: 24%;
  bottom: 18%;
  border-radius: 2px;
  background: linear-gradient(to bottom, #fffdf8 30%, #d8414f 30% 34%, #fffdf8 34%);
  box-shadow: 3px 5px 8px -3px rgba(60, 36, 12, 0.55);
  transform: rotate(-3deg);
}
.theme-preview[data-preview='dark'] > span {
  background: linear-gradient(to bottom, #f2e6cd 30%, #c9414a 30% 34%, #f2e6cd 34%);
  box-shadow: 0 6px 10px -3px rgba(0, 0, 0, 0.7);
}
.theme-name { font-weight: 650; font-size: 0.95rem; }
.theme input:checked + .theme-preview,
.theme input:focus-visible + .theme-preview { outline: 3px solid var(--pen); outline-offset: 3px; }
.theme input:checked ~ .theme-name { color: var(--pen); }
.theme-hint { display: block; margin-top: 14px; }
</style>
