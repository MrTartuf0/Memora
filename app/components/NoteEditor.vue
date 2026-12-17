<script setup lang="ts">
// Scrivere su un post-it da attaccare alla carta.
const props = defineProps<{ open: boolean, note?: string }>()
const emit = defineEmits<{ save: [text: string], close: [] }>()

const text = ref('')
watch(() => [props.open, props.note] as const, ([open]) => {
  if (open) text.value = props.note ?? ''
}, { immediate: true })

function submit() {
  emit('save', text.value)
}
</script>

<template>
  <BaseSheet :open="open" :title="note ? 'Il tuo post-it' : 'Nuovo post-it'" @close="emit('close')">
    <form @submit.prevent="submit">
      <PostIt class="pad" :tilt="-1">
        <label class="sr-only" for="note-text">Testo del post-it</label>
        <textarea
          id="note-text"
          v-model="text"
          class="pad-input"
          rows="5"
          placeholder="Un trucco per ricordarla…"
        />
      </PostIt>
      <p class="field-hint hint">Poche parole: un acronimo, un'immagine, il collegamento con un'altra carta.</p>
      <div class="actions">
        <button type="submit" class="btn btn-primary" :disabled="!text.trim() && !note">
          {{ note && !text.trim() ? 'Stacca il post-it' : 'Attacca il post-it' }}
        </button>
      </div>
    </form>
  </BaseSheet>
</template>

<style scoped>
.pad { margin: 6px 6px 0; padding: 14px 16px; }
.pad-input {
  display: block;
  width: 100%;
  min-height: 150px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--pen);
  font-family: var(--font-hand);
  font-size: 1.6rem;
  font-weight: 550;
  line-height: 1.2;
  resize: none;
}
.pad-input::placeholder { color: color-mix(in srgb, var(--pen) 45%, transparent); }
.pad-input:focus { outline: none; }
.hint { display: block; margin: 16px 0; }
.actions { display: flex; gap: 10px; }
.actions > * { flex: 1; }
</style>
