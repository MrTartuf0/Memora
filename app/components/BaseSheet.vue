<script setup lang="ts">
const props = defineProps<{ open: boolean, title: string }>()
const emit = defineEmits<{ close: [] }>()

const dialog = ref<HTMLDialogElement | null>(null)

function sync() {
  const d = dialog.value
  if (!d) return
  if (props.open && !d.open) d.showModal()
  else if (!props.open && d.open) d.close()
}

watch(() => props.open, sync, { flush: 'post' })
onMounted(sync)

function onCancel(e: Event) {
  e.preventDefault()
  emit('close')
}

function onClick(e: MouseEvent) {
  // tocco sullo sfondo scuro fuori dal pannello
  if (e.target === dialog.value) emit('close')
}
</script>

<template>
  <dialog ref="dialog" class="sheet" :aria-label="title" @cancel="onCancel" @click="onClick">
    <div v-if="open" class="sheet-body">
      <div class="sheet-head">
        <h2 class="sheet-title">{{ title }}</h2>
        <button type="button" class="icon-btn sheet-close" aria-label="Chiudi" @click="emit('close')">
          <Icon name="close" />
        </button>
      </div>
      <slot />
    </div>
  </dialog>
</template>

<style scoped>
.sheet-close { color: var(--ink); margin-right: -8px; }
.sheet-close:hover { background: color-mix(in srgb, var(--paper-edge) 50%, transparent); }
</style>
