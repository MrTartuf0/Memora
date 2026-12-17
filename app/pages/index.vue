<script setup lang="ts">
const { decks, deckStats, createDeck } = useMemora()

const totals = computed(() => decks.value.reduce((acc, d) => {
  const s = deckStats(d)
  acc.due += s.due
  acc.new += s.new
  return acc
}, { due: 0, new: 0 }))

const summary = computed(() => {
  const { due, new: fresh } = totals.value
  if (!decks.value.length) return 'Nessun mazzo ancora. Importa delle carte o creane uno vuoto.'
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  if (due && fresh) return `Da ripassare adesso: ${plural(due, 'carta', 'carte')}. Ne hai altre ${fresh} mai viste.`
  if (due) return `Da ripassare adesso: ${plural(due, 'carta', 'carte')}.`
  if (fresh) return `Niente da ripassare adesso. Hai ${plural(fresh, 'carta mai vista', 'carte mai viste')}.`
  return 'Tutto ripassato. Le prossime carte tornano più avanti.'
})

const showNew = ref(false)
const newTitle = ref('')
const newDescription = ref('')

function openNew() {
  newTitle.value = ''
  newDescription.value = ''
  showNew.value = true
}

function create() {
  if (!newTitle.value.trim()) return
  const id = createDeck({ title: newTitle.value, description: newDescription.value })
  showNew.value = false
  navigateTo(`/deck/${id}`)
}
</script>

<template>
  <main class="page">
    <header class="topbar home-bar">
      <h1 class="brand">Memora</h1>
      <div class="topbar-actions">
        <NuxtLink to="/import" class="icon-btn" aria-label="Importa carte">
          <Icon name="import" />
        </NuxtLink>
        <NuxtLink to="/settings" class="icon-btn" aria-label="Impostazioni">
          <Icon name="settings" />
        </NuxtLink>
      </div>
    </header>

    <p class="lead today">{{ summary }}</p>

    <section v-if="decks.length" class="deck-list" aria-label="Mazzi">
      <DeckItem v-for="deck in decks" :key="deck.id" :deck="deck" />
    </section>

    <div class="btn-row home-actions">
      <button type="button" class="btn" @click="openNew">
        <Icon name="plus" />
        Nuovo mazzo
      </button>
      <NuxtLink to="/import" class="btn">
        <Icon name="import" />
        Importa carte
      </NuxtLink>
    </div>

    <BaseSheet :open="showNew" title="Nuovo mazzo" @close="showNew = false">
      <form @submit.prevent="create">
        <label class="field">
          <span class="field-label">Nome</span>
          <input v-model="newTitle" class="input" type="text" required placeholder="Es. Reti di calcolatori" autocomplete="off">
        </label>
        <label class="field">
          <span class="field-label">Descrizione</span>
          <input v-model="newDescription" class="input" type="text" placeholder="Facoltativa" autocomplete="off">
        </label>
        <button type="submit" class="btn btn-primary btn-block" :disabled="!newTitle.trim()">Crea mazzo</button>
      </form>
    </BaseSheet>
  </main>
</template>

<style scoped>
.home-bar { margin-top: 10px; }

.brand {
  margin: 0;
  font-family: var(--font-print);
  font-size: 2.125rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1;
  padding-bottom: 8px;
  /* il nome scritto sulla riga rossa della scheda */
  background: linear-gradient(var(--red), var(--red)) left bottom / 100% 2px no-repeat;
}

.today { margin: 6px 0 26px; font-size: 1.0625rem; }

.deck-list {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 26px;
  padding-right: 10px;
}

.home-actions { margin-top: 34px; }
</style>
