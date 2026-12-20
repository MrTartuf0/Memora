<script setup lang="ts">
import type { CardData, CardEditorPatch, CardImage, DeckSource } from '~/utils/types'

const props = defineProps<{
  open: boolean
  /** null = nuova carta */
  card: CardData | null
  deckTags?: string[]
  /** fonti del mazzo: la carta può rimandare a una pagina di una di queste */
  sources?: DeckSource[]
}>()

const emit = defineEmits<{
  save: [patch: CardEditorPatch]
  delete: []
  close: []
}>()

const { show } = useToast()

const front = ref('')
const back = ref('')
const tagsText = ref('')
const source = ref('')
const refSource = ref('')
const refPage = ref<number | ''>('')
const note = ref('')
const preview = ref(false)

// immagine: la foto viene ridotta e salvata sul dispositivo appena la scegli, la carta la usa quando salvi
const imageSrc = ref<string | null>(null)
const imageSide = ref<'front' | 'back'>('back')
const caption = ref('')
const linkUrl = ref('')
const busy = ref(false)
const viewer = ref<string | null>(null)
const image = computed<CardImage | null>(() => imageSrc.value
  ? { src: imageSrc.value, ...(caption.value.trim() ? { caption: caption.value.trim() } : {}), ...(imageSide.value === 'front' ? { side: 'front' as const } : {}) }
  : null)

async function onPick(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  busy.value = true
  try {
    imageSrc.value = await storeImageFile(file)
  }
  catch {
    show('Non riesco a salvare questa immagine sul dispositivo')
  }
  finally {
    busy.value = false
  }
}

function useLink() {
  const url = linkUrl.value.trim()
  if (!isSafeImageSrc(url)) {
    show('Serve un indirizzo che inizia con https://')
    return
  }
  imageSrc.value = url
  linkUrl.value = ''
}

function removeImage() {
  imageSrc.value = null
  caption.value = ''
}

watch(() => [props.open, props.card] as const, ([open]) => {
  if (!open) return
  front.value = props.card?.front ?? ''
  back.value = props.card?.back ?? ''
  tagsText.value = (props.card?.tags ?? []).join(', ')
  source.value = props.card?.source ?? ''
  refSource.value = props.card?.ref?.source ?? ''
  refPage.value = props.card?.ref?.page ?? ''
  note.value = props.card?.note ?? ''
  imageSrc.value = props.card?.image?.src ?? null
  imageSide.value = props.card?.image?.side === 'front' ? 'front' : 'back'
  caption.value = props.card?.image?.caption ?? ''
  linkUrl.value = ''
  preview.value = false
}, { immediate: true })

const currentTags = computed(() => cleanTags(tagsText.value))
const suggestions = computed(() => (props.deckTags ?? []).filter(t => !currentTags.value.includes(t)).slice(0, 12))

function addTag(tag: string) {
  tagsText.value = [...currentTags.value, tag].join(', ')
}

function submit() {
  if (!front.value.trim()) return
  if (busy.value) return
  const page = Number(refPage.value)
  const ref = refSource.value ? { source: refSource.value, ...(Number.isInteger(page) && page >= 1 ? { page } : {}) } : null
  emit('save', { front: front.value, back: back.value, tags: currentTags.value, source: source.value, note: note.value, image: image.value, ref })
}
</script>

<template>
  <BaseSheet :open="open" :title="card ? 'Modifica carta' : 'Nuova carta'" @close="emit('close')">
    <form @submit.prevent="submit">
      <label class="field">
        <span class="field-label">Domanda</span>
        <textarea v-model="front" class="textarea" rows="3" required placeholder="Cos'è la ShimCache?" />
      </label>

      <div class="field">
        <div class="answer-head">
          <label class="field-label" for="card-back">Risposta</label>
          <button type="button" class="btn-text" @click="preview = !preview">
            {{ preview ? 'Torna al testo' : 'Anteprima' }}
          </button>
        </div>
        <div v-if="preview" class="preview">
          <MdText v-if="back.trim()" :text="back" />
          <p v-else class="field-hint">Nessuna risposta.</p>
        </div>
        <textarea
          v-else
          id="card-back"
          v-model="back"
          class="textarea"
          rows="8"
          placeholder="Scrivi la risposta. **parola** la evidenzia, `comando` per il codice, - per gli elenchi."
        />
        <span class="field-hint">**grassetto** diventa evidenziato, `codice` per i comandi, righe con - per gli elenchi.</span>
      </div>

      <div class="field">
        <span id="image-label" class="field-label">Immagine</span>
        <div v-if="image" class="image-edit">
          <CardImage :image="image" size="thumb" :tilt="-2" @open="viewer = $event" />
          <div class="image-opts">
            <div class="image-side" role="radiogroup" aria-labelledby="image-label">
              <label class="radio">
                <input v-model="imageSide" type="radio" value="back">
                <span>Sul retro, con la risposta</span>
              </label>
              <label class="radio">
                <input v-model="imageSide" type="radio" value="front">
                <span>Sul fronte, come indizio</span>
              </label>
            </div>
            <input v-model="caption" class="input" type="text" maxlength="200" placeholder="Didascalia (facoltativa)" aria-label="Didascalia dell'immagine">
            <div class="image-btns">
              <label class="btn btn-small file-btn">
                Cambia
                <input type="file" accept="image/*" class="sr-only" @change="onPick">
              </label>
              <button type="button" class="btn btn-small" @click="removeImage">Togli</button>
            </div>
          </div>
        </div>
        <div v-else class="image-add">
          <label class="btn file-btn" :class="{ busy }">
            <Icon name="image" />
            {{ busy ? 'Salvo l\'immagine…' : 'Aggiungi foto o screenshot' }}
            <input type="file" accept="image/*" class="sr-only" :disabled="busy" @change="onPick">
          </label>
          <details class="image-link">
            <summary>oppure un indirizzo web</summary>
            <div class="image-link-row">
              <input v-model="linkUrl" class="input" type="url" inputmode="url" placeholder="https://…" aria-label="Indirizzo dell'immagine" @keydown.enter.prevent="useLink">
              <button type="button" class="btn btn-small" :disabled="!linkUrl.trim()" @click="useLink">Usa</button>
            </div>
          </details>
        </div>
        <span class="field-hint">Uno schema o la foto di una slide: la rivedi ogni volta insieme alla risposta e si ricorda meglio. Resta salvata su questo dispositivo.</span>
      </div>

      <label class="field">
        <span class="field-label">Tag</span>
        <input v-model="tagsText" class="input" type="text" placeholder="forensic, windows" autocapitalize="none">
      </label>
      <div v-if="suggestions.length" class="chips suggestions">
        <button v-for="t in suggestions" :key="t" type="button" class="chip" @click="addTag(t)">{{ t }}</button>
      </div>

      <label class="field">
        <span class="field-label">Fonte</span>
        <input v-model="source" class="input" type="text" placeholder="Dispensa 6, p. 12">
      </label>

      <div v-if="sources?.length" class="field">
        <span id="card-ref-label" class="field-label">Dove rileggerla</span>
        <div class="ref-row" role="group" aria-labelledby="card-ref-label">
          <select v-model="refSource" class="select" aria-label="Dispensa">
            <option value="">Nessuna dispensa</option>
            <option v-for="s in sources" :key="s.id" :value="s.id">{{ s.title }}</option>
          </select>
          <input
            v-model.number="refPage"
            class="input ref-page"
            type="number"
            inputmode="numeric"
            min="1"
            placeholder="pag."
            aria-label="Pagina del PDF"
            :disabled="!refSource"
          >
        </div>
        <span class="field-hint">La pagina è quella del PDF, come la mostra il lettore: dalla carta si apre lì.</span>
      </div>

      <div class="field">
        <label class="field-label" for="card-note">Post-it</label>
        <PostIt class="note-pad" :tilt="-0.6">
          <textarea id="card-note" v-model="note" class="note-input" rows="3" placeholder="Un trucco per ricordarla (facoltativo)" />
        </PostIt>
      </div>

      <div class="editor-actions">
        <button type="submit" class="btn btn-primary" :disabled="!front.trim() || busy">
          {{ card ? 'Salva modifiche' : 'Aggiungi carta' }}
        </button>
        <ConfirmButton v-if="card" label="Elimina carta" @confirm="emit('delete')" />
      </div>
    </form>
    <ImageViewer :url="viewer" :caption="image?.caption" @close="viewer = null" />
  </BaseSheet>
</template>

<style scoped>
.answer-head { display: flex; align-items: center; justify-content: space-between; }
.ref-row { display: grid; grid-template-columns: 1fr 96px; gap: 8px; }
.ref-page:disabled { opacity: 0.5; }
.preview {
  min-height: 160px;
  max-height: 50dvh;
  overflow-y: auto;
  padding: 12px 14px;
  border: 1.5px solid var(--paper-edge);
  border-radius: 8px;
  font-family: var(--font-print);
  font-size: 1.05rem;
  line-height: 1.55;
}
.suggestions { margin: -8px 0 12px; }
.suggestions .chip { border: 1px solid var(--paper-edge); box-shadow: 0 1px 0 var(--paper-edge); }
.note-pad { margin: 4px 4px 0; padding: 10px 14px; }
.note-input {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--pen);
  font-family: var(--font-hand);
  font-size: 1.4rem;
  font-weight: 550;
  line-height: 1.2;
  resize: vertical;
}
.note-input::placeholder { color: color-mix(in srgb, var(--pen) 45%, transparent); }
.note-input:focus { outline: none; }
.editor-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 6px; }

.image-edit { display: flex; gap: 16px; align-items: flex-start; padding: 12px 2px 4px; }
.image-edit .print { flex: none; }
.image-opts { flex: 1; min-width: 0; display: grid; gap: 8px; }
.image-side .radio { display: flex; align-items: center; gap: 8px; min-height: 36px; cursor: pointer; font-size: 0.95rem; }
.image-side input { width: 18px; height: 18px; accent-color: var(--pen); }
.image-btns { display: flex; gap: 8px; }
.btn-small { min-height: 40px; padding: 6px 14px; }
.file-btn { cursor: pointer; }
.file-btn.busy { opacity: 0.7; cursor: progress; }
.image-add { display: grid; gap: 8px; justify-items: start; }
.image-link summary { cursor: pointer; color: var(--ink-soft); font-size: 0.92rem; min-height: 32px; }
.image-link-row { display: flex; gap: 8px; margin-top: 6px; }
.image-link-row .input { flex: 1; min-width: 0; }
.editor-actions > * { flex: 1 1 10rem; }
</style>
