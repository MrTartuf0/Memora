<script setup lang="ts">
import type { CardData } from '~/utils/types'

const props = defineProps<{
  open: boolean
  /** null = nuova carta */
  card: CardData | null
  deckTags?: string[]
}>()

const emit = defineEmits<{
  save: [patch: { front: string, back: string, tags: string[], source: string }]
  delete: []
  close: []
}>()

const front = ref('')
const back = ref('')
const tagsText = ref('')
const source = ref('')
const preview = ref(false)

watch(() => [props.open, props.card] as const, ([open]) => {
  if (!open) return
  front.value = props.card?.front ?? ''
  back.value = props.card?.back ?? ''
  tagsText.value = (props.card?.tags ?? []).join(', ')
  source.value = props.card?.source ?? ''
  preview.value = false
}, { immediate: true })

const currentTags = computed(() => cleanTags(tagsText.value))
const suggestions = computed(() => (props.deckTags ?? []).filter(t => !currentTags.value.includes(t)).slice(0, 12))

function addTag(tag: string) {
  tagsText.value = [...currentTags.value, tag].join(', ')
}

function submit() {
  if (!front.value.trim()) return
  emit('save', { front: front.value, back: back.value, tags: currentTags.value, source: source.value })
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
        <div v-if="preview" class="preview paper squared">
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

      <div class="editor-actions">
        <button type="submit" class="btn btn-primary" :disabled="!front.trim()">
          {{ card ? 'Salva modifiche' : 'Aggiungi carta' }}
        </button>
        <ConfirmButton v-if="card" label="Elimina carta" @confirm="emit('delete')" />
      </div>
    </form>
  </BaseSheet>
</template>

<style scoped>
.answer-head { display: flex; align-items: center; justify-content: space-between; }
.preview {
  min-height: 160px;
  max-height: 50dvh;
  overflow-y: auto;
  padding: 12px 12px 12px calc(var(--margin) + 12px);
  color: var(--ink);
  border: 1.5px solid var(--rule);
  border-radius: 10px;
  box-shadow: none;
}
.suggestions { margin: -6px 0 12px; }
.suggestions .chip { color: var(--text); border-color: var(--rule); }
.editor-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 6px; }
.editor-actions > * { flex: 1 1 10rem; }
</style>
