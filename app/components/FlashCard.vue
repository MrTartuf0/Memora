<script setup lang="ts">
import type { CardData } from '~/utils/types'

const props = defineProps<{
  card: CardData
  flipped: boolean
  /** testo nell'intestazione della scheda, es. "Domanda 2 di 3" */
  label?: string
}>()
const emit = defineEmits<{ flip: [] }>()

function onFrontClick() {
  // si gira solo dalla domanda: sul retro si scorre e si legge senza rigirarla per sbaglio
  if (!props.flipped) emit('flip')
}
</script>

<template>
  <div class="fc">
    <Transition name="flip" mode="out-in">
      <article
        v-if="!flipped"
        key="front"
        class="fc-face fc-front paper ruled"
        role="button"
        tabindex="0"
        aria-label="Domanda: tocca per vedere la risposta"
        @click="onFrontClick"
      >
        <header class="fc-head">
          <span class="fc-label">{{ label }}</span>
          <span v-if="card.tags?.length" class="tag">{{ card.tags[0] }}</span>
        </header>
        <MdText class="fc-question" :text="card.front" />
      </article>

      <article v-else key="back" class="fc-face fc-back paper squared" aria-live="polite">
        <MdText class="fc-question-small" :text="card.front" />
        <MdText v-if="card.back" class="fc-answer" :text="card.back" />
        <p v-else class="fc-empty">Questa carta non ha ancora una risposta. Aggiungila con la matita in alto.</p>
        <p v-if="card.source" class="fc-source">{{ card.source }}</p>
      </article>
    </Transition>
  </div>
</template>

<style scoped>
.fc {
  height: 100%;
  min-height: 260px;
}

.fc-face {
  height: 100%;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}

.fc-front {
  cursor: pointer;
  padding: 0 20px 24px;
}

.fc-head {
  height: var(--head);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 0.875rem;
  font-weight: 650;
  color: var(--text-faint);
}

.fc-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.fc-question {
  font-family: var(--font-print);
  font-size: 1.375rem;
  font-weight: 480;
  line-height: var(--line);
  padding-top: 3px;
  color: var(--text);
}
.fc-question :deep(p),
.fc-question :deep(ul),
.fc-question :deep(ol) { margin-bottom: 0; }
.fc-question :deep(mark) { font-weight: 600; }

.fc-back {
  padding: 18px 18px 24px calc(var(--margin) + 14px);
  color: var(--ink);
}

.fc-question-small {
  font-family: var(--font-print);
  font-size: 0.95rem;
  line-height: 1.4;
  color: var(--text-faint);
  margin-bottom: 14px;
}
.fc-question-small :deep(mark) { background: none; font-weight: 600; }

.fc-answer {
  font-size: 1.0625rem;
  line-height: 1.55;
}
.fc-answer :deep(mark) { color: var(--ink-strong); }
.fc-answer :deep(code) { color: var(--text); }

.fc-empty { color: var(--text-faint); font-style: italic; margin: 0; }

.fc-source {
  margin: 18px 0 0;
  font-size: 0.8rem;
  color: var(--text-faint);
  text-align: right;
}
</style>
