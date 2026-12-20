<script setup lang="ts">
import type { DeckSource, SourceRef } from '~/utils/types'
import { matchSource, refLabel } from '~/utils/sources'

/*
 * Si apre quando una carta rimanda a una dispensa che su questo dispositivo non c'è ancora:
 * scegli il PDF (resta qui), poi "Apri a pag. N".
 */
const props = defineProps<{ deckId: string, sources: DeckSource[], target: SourceRef | null }>()
const emit = defineEmits<{ close: [] }>()

const dispense = useDispense()
const { show } = useToast()
const busy = ref(false)

const source = computed(() => (props.target ? props.sources.find(s => s.id === props.target!.source) : undefined))
const ready = computed(() => !!(props.target && dispense.linked(props.deckId)[props.target.source]))
const label = computed(() => (props.target ? refLabel(props.target, props.sources) : ''))

async function onFiles(e: Event) {
  const input = e.target as HTMLInputElement
  const files = [...(input.files ?? [])]
  input.value = ''
  if (!files.length || !source.value) return
  busy.value = true
  try {
    // un solo PDF con un nome diverso: è quello che hai scelto per questa dispensa
    const only = files.length === 1 && !matchSource(files[0]!.name, props.sources) ? source.value.id : undefined
    const { linked, unmatched } = await dispense.link(props.deckId, props.sources, files, only)
    if (linked.length) show(linked.length === 1 ? `Collegata: ${linked[0]!.title}` : `${linked.length} dispense collegate`)
    else if (unmatched.length) show('Non riconosco questi file: scegli il PDF della dispensa')
  }
  catch {
    show('Non riesco a salvare il PDF su questo dispositivo')
  }
  finally {
    busy.value = false
  }
}

function openNow() {
  if (!props.target) return
  const result = dispense.open(props.deckId, props.target)
  if (result === 'opened') emit('close')
  else if (result === 'blocked') show('Il browser ha bloccato la nuova scheda: consenti le finestre per questo sito')
}
</script>

<template>
  <BaseSheet :open="!!target" title="Rileggi sulla dispensa" @close="emit('close')">
    <template v-if="source">
      <p class="lead-small"><strong>{{ label }}</strong></p>
      <template v-if="ready">
        <p class="small">La dispensa è su questo dispositivo.</p>
        <button type="button" class="btn btn-primary btn-block" @click="openNow">
          <Icon name="book" />{{ target?.page ? `Apri a pagina ${target.page}` : 'Apri la dispensa' }}
        </button>
      </template>
      <template v-else>
        <p class="small">
          Il PDF non è ancora su questo dispositivo. Sceglilo dalla memoria del telefono o del computer:
          resta solo qui e non viene caricato da nessuna parte.
          <template v-if="source.file"> Il file originale si chiama <code>{{ source.file }}</code>.</template>
        </p>
        <p class="small muted-ink">Puoi sceglierne anche più di uno: li riconosco dal nome e collego tutte le dispense del mazzo.</p>
        <label class="btn btn-primary btn-block file-btn" :class="{ busy }">
          {{ busy ? 'Salvo…' : 'Scegli i PDF' }}
          <input type="file" accept=".pdf,application/pdf" multiple class="sr-only" :disabled="busy" @change="onFiles">
        </label>
      </template>
    </template>
  </BaseSheet>
</template>

<style scoped>
.lead-small { margin: 0 0 8px; }
.small { margin: 0 0 12px; line-height: 1.5; }
.muted-ink { color: var(--ink-soft); }
.file-btn { cursor: pointer; }
.file-btn.busy { opacity: 0.7; }
code { font-family: var(--font-code); font-size: 0.85em; word-break: break-all; }
</style>
