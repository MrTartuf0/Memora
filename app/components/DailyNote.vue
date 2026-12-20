<script setup lang="ts">
// Il post-it sulla scrivania: cosa c'è da fare oggi e quanto manca all'esame.
const { decks, deckStats, examOf, state } = useMemora()

const totals = computed(() => decks.value.reduce((acc, d) => {
  const s = deckStats(d)
  acc.due += s.due
  acc.new += s.new
  return acc
}, { due: 0, new: 0 }))

// la data di oggi, timbrata sul post-it
const today = computed(() => new Date(state.now))

const exam = computed(() => {
  const now = state.now
  let best: { title: string, date: Date } | null = null
  for (const deck of decks.value) {
    const iso = examOf(deck.id)
    if (!iso) continue
    const date = new Date(iso)
    if (date.getTime() < now - 6 * 3_600_000) continue
    if (!best || date < best.date) best = { title: deck.title, date }
  }
  return best
})
</script>

<template>
  <PostIt class="daily" :tilt="-2.5">
    <span class="date-stamp" aria-hidden="true">
      <span class="date-day">{{ today.getDate() }}</span>
      <span class="date-month">{{ today.toLocaleDateString('it-IT', { month: 'short' }).replace('.', '') }}</span>
    </span>
    <p class="daily-head">Oggi</p>
    <ul class="daily-list">
      <li v-if="!decks.length">importa le tue domande</li>
      <template v-else>
        <li v-if="totals.due">{{ totals.due }} da ripassare</li>
        <li v-if="totals.new">{{ totals.new }} mai viste</li>
        <li v-if="!totals.due && !totals.new">tutto ripassato</li>
      </template>
    </ul>
    <p v-if="exam" class="daily-exam">
      Esame {{ countdown(exam.date) }}<br>
      <span class="daily-when">{{ formatExamDate(exam.date) }}</span>
    </p>
  </PostIt>
</template>

<style scoped>
.daily {
  width: 190px;
  padding: 12px 16px 16px;
}

/* il timbro tondo con la data, in inchiostro vermiglio */
.date-stamp {
  position: absolute;
  top: 8px;
  right: 10px;
  display: grid;
  place-items: center;
  align-content: center;
  width: 46px;
  height: 46px;
  border: 2px solid var(--pen-red-text);
  border-radius: 50%;
  box-shadow: inset 0 0 0 2px var(--postit), inset 0 0 0 3.2px var(--pen-red-text);
  color: var(--pen-red-text);
  font-family: var(--font-ui);
  line-height: 1;
  transform: rotate(14deg);
  opacity: 0.9;
}
.date-day { font-size: 1.05rem; font-weight: 800; font-variant-numeric: tabular-nums; }
.date-month { font-size: 0.6rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; margin-top: 1px; }
.daily-head {
  margin: 0 0 2px;
  font-size: 1.7rem;
  font-weight: 700;
  text-decoration: underline;
  text-decoration-thickness: 2px;
  text-underline-offset: 4px;
}
.daily-list { margin: 0; padding: 0; list-style: none; }
.daily-list li::before { content: '– '; }
.daily-exam {
  margin: 8px 0 0;
  color: var(--pen-red-text);
  font-weight: 700;
}
.daily-when { font-weight: 550; color: var(--pen); }
</style>
