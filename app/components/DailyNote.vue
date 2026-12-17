<script setup lang="ts">
// Il post-it sulla scrivania: cosa c'è da fare oggi e quanto manca all'esame.
const { decks, deckStats, state } = useMemora()

const totals = computed(() => decks.value.reduce((acc, d) => {
  const s = deckStats(d)
  acc.due += s.due
  acc.new += s.new
  return acc
}, { due: 0, new: 0 }))

const exam = computed(() => {
  const now = state.now
  let best: { title: string, date: Date } | null = null
  for (const [id, iso] of Object.entries(state.settings.exams)) {
    const date = new Date(iso)
    const deck = decks.value.find(d => d.id === id)
    if (!deck || date.getTime() < now - 6 * 3_600_000) continue
    if (!best || date < best.date) best = { title: deck.title, date }
  }
  return best
})
</script>

<template>
  <PostIt class="daily" :tilt="-2.5">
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
  color: var(--pen-red);
  font-weight: 700;
}
.daily-when { font-weight: 550; color: var(--pen); }
</style>
