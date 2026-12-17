<script setup lang="ts">
const { decks, createDeck } = useMemora()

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
  <main class="page desk">
    <header class="topbar desk-bar">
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

    <div class="desk-top">
      <DeskPencil class="desk-pencil-pos" />
      <DailyNote class="desk-note" />
    </div>

    <section v-if="decks.length" class="desk-decks" aria-label="I tuoi mazzi">
      <DeckItem v-for="deck in decks" :key="deck.id" :deck="deck" />
    </section>

    <div class="desk-actions">
      <button type="button" class="empty-slot" @click="openNew">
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
.desk-bar { margin-top: 10px; }

.brand {
  margin: 0;
  font-family: var(--font-print);
  font-optical-sizing: auto;
  font-size: 2.25rem;
  font-weight: 700;
  letter-spacing: -0.025em;
  line-height: 1;
  text-shadow: var(--desk-text-shadow);
}

/* il post-it e la matita con cui l'hai scritto */
.desk-top {
  position: relative;
  margin: 6px 0 34px;
}
.desk-note {
  position: relative;
  z-index: 1;
  margin: 0 10px 0 auto;
}
.desk-pencil-pos {
  position: absolute;
  z-index: 2;
  left: 2px;
  bottom: -6px;
  width: min(44vw, 186px);
  transform: rotate(-19deg);
  transform-origin: 0 100%;
  pointer-events: none;
}

.desk-decks {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 30px;
}

.desk-actions {
  display: grid;
  gap: 14px;
  margin-top: 36px;
}

/* il posto vuoto sulla scrivania dove appoggiare un mazzo nuovo */
.empty-slot {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 76px;
  border: 2px dashed color-mix(in srgb, var(--desk-ink) 35%, transparent);
  border-radius: 6px;
  background: color-mix(in srgb, var(--desk-ink) 5%, transparent);
  color: var(--desk-ink);
  font-weight: 700;
  text-shadow: var(--desk-text-shadow);
  cursor: pointer;
}
.empty-slot svg { width: 22px; height: 22px; }
.empty-slot:hover { background: color-mix(in srgb, var(--desk-ink) 8%, transparent); }

@media (min-width: 560px) {
  .desk-actions { grid-template-columns: 1fr 1fr; align-items: center; }
}
</style>
