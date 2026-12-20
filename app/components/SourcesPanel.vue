<script setup lang="ts">
import type { Deck } from '~/utils/types'

/*
 * Le dispense del mazzo nella pagina del mazzo: quali sono collegate su questo dispositivo,
 * e il tasto per collegarle tutte in una volta (riconosciute dal nome del file).
 */
const props = defineProps<{ deck: Deck }>()

const dispense = useDispense()
const { show } = useToast()
const busy = ref(false)

const sources = computed(() => props.deck.sources ?? [])
const linked = computed(() => dispense.linked(props.deck.id))
const linkedCount = computed(() => sources.value.filter(s => linked.value[s.id]).length)
const cardsPer = computed(() => {
  const n: Record<string, number> = {}
  for (const c of props.deck.cards) if (c.ref) n[c.ref.source] = (n[c.ref.source] ?? 0) + 1
  return n
})

onMounted(() => { void dispense.preload(props.deck.id) })

async function onFiles(e: Event, only?: string) {
  const input = e.target as HTMLInputElement
  const files = [...(input.files ?? [])]
  input.value = ''
  if (!files.length) return
  busy.value = true
  try {
    const { linked: done, unmatched } = await dispense.link(props.deck.id, sources.value, files, only)
    const parts: string[] = []
    if (done.length) parts.push(done.length === 1 ? `Collegata: ${done[0]!.title}` : `${done.length} dispense collegate`)
    if (unmatched.length) parts.push(unmatched.length === 1 ? `non riconosco ${unmatched[0]}` : `${unmatched.length} file non riconosciuti`)
    show(parts.join('; ') || 'Nessun PDF collegato')
  }
  catch {
    show('Non riesco a salvare i PDF su questo dispositivo')
  }
  finally {
    busy.value = false
  }
}

async function unlink(id: string) {
  await dispense.unlink(props.deck.id, id)
  show('Dispensa scollegata da questo dispositivo')
}

function sizeLabel(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(bytes / 1024))} kB`
}
</script>

<template>
  <section v-if="sources.length" class="section">
    <div class="list-head">
      <h2 class="section-title">Dispense</h2>
      <label class="btn btn-small file-btn" :class="{ busy }">
        <Icon name="book" />{{ busy ? 'Salvo…' : 'Collega i PDF' }}
        <input type="file" accept=".pdf,application/pdf" multiple class="sr-only" :disabled="busy" @change="onFiles">
      </label>
    </div>
    <p class="muted small">
      Le carte rimandano alla pagina dove rileggere l'argomento. I PDF che colleghi restano solo su questo dispositivo:
      non finiscono nella repo né nei backup. Collegate qui: {{ linkedCount }} su {{ sources.length }}.
    </p>
    <ul class="sources paper">
      <li v-for="s in sources" :key="s.id" class="source" :class="{ on: linked[s.id] }">
        <span class="source-title">{{ s.title }}</span>
        <span class="source-meta">
          <template v-if="cardsPer[s.id]">{{ cardsPer[s.id] }} {{ cardsPer[s.id] === 1 ? 'carta' : 'carte' }}</template>
          <template v-if="linked[s.id]">, collegata ({{ sizeLabel(linked[s.id]!.size) }})</template>
          <template v-else-if="s.file">, file <code>{{ s.file }}</code></template>
        </span>
        <span class="source-actions">
          <button v-if="linked[s.id]" type="button" class="btn-text" @click="unlink(s.id)">Scollega</button>
          <label v-else class="btn-text file-btn">
            Scegli il PDF
            <input type="file" accept=".pdf,application/pdf" class="sr-only" :disabled="busy" @change="onFiles($event, s.id)">
          </label>
        </span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.file-btn { cursor: pointer; }
.file-btn.busy { opacity: 0.7; }
.sources {
  list-style: none;
  margin: 12px 0 0;
  padding: 4px 16px;
}
.source {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 2px 12px;
  padding: 10px 0;
}
.source + .source { border-top: 2px dotted color-mix(in srgb, var(--ink) 18%, transparent); }
.source-title { font-weight: 650; }
.source-meta { grid-column: 1; font-size: 0.85rem; color: var(--ink-soft); }
.source-meta code { font-family: var(--font-code); font-size: 0.85em; word-break: break-all; }
.source-actions { grid-column: 2; grid-row: 1 / span 2; align-self: center; }
.source.on .source-title::before {
  content: '';
  display: inline-block;
  width: 9px;
  height: 9px;
  margin-right: 8px;
  border-radius: 50%;
  background: var(--mild-green);
  box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--ink) 30%, transparent);
  vertical-align: 1px;
}
</style>
