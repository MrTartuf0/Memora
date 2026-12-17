<script setup lang="ts">
/* L'immagine ingrandita: tutto lo schermo, tocca per vederla a grandezza piena e scorrerla. */

const props = defineProps<{ url: string | null, caption?: string }>()
const emit = defineEmits<{ close: [] }>()

const dialog = ref<HTMLDialogElement | null>(null)
const zoom = ref(false)

function sync() {
  const d = dialog.value
  if (!d) return
  if (props.url && !d.open) {
    zoom.value = false
    d.showModal()
  }
  else if (!props.url && d.open) {
    d.close()
  }
}
watch(() => props.url, sync, { flush: 'post' })
onMounted(sync)

function onCancel(e: Event) {
  e.preventDefault()
  emit('close')
}
</script>

<template>
  <dialog ref="dialog" class="viewer" aria-label="Immagine ingrandita" @cancel="onCancel" @click.self="emit('close')">
    <div v-if="url" class="viewer-body" :class="{ zoom }" @click.self="emit('close')">
      <img
        :src="url"
        :alt="caption || 'Immagine della carta'"
        :title="zoom ? 'Tocca per adattarla allo schermo' : 'Tocca per vederla a grandezza piena'"
        @click="zoom = !zoom"
      >
    </div>
    <p v-if="url && caption" class="viewer-caption">{{ caption }}</p>
    <button type="button" class="icon-btn viewer-close" aria-label="Chiudi l'immagine" @click="emit('close')">
      <Icon name="close" />
    </button>
  </dialog>
</template>

<style scoped>
.viewer {
  width: 100vw;
  height: 100dvh;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  background: rgba(16, 12, 8, 0.97);
  color: #f6efe2;
}
.viewer::backdrop { background: transparent; }
.viewer[open] { display: flex; flex-direction: column; }

.viewer-body {
  flex: 1;
  min-height: 0;
  display: grid;
  place-items: center;
  padding: calc(var(--safe-top) + 56px) 12px 12px;
  overflow: auto;
}
.viewer-body img {
  display: block;
  max-width: 100%;
  max-height: 100%;
  background: #fff;
  border-radius: 2px;
  cursor: zoom-in;
}
.viewer-body.zoom { place-items: start; }
.viewer-body.zoom img { max-width: none; max-height: none; cursor: zoom-out; }

.viewer-caption {
  margin: 0;
  padding: 4px 20px calc(var(--safe-bottom) + 16px);
  font-family: var(--font-hand);
  font-size: 1.5rem;
  text-align: center;
}

.viewer-close {
  position: absolute;
  top: calc(var(--safe-top) + 8px);
  right: 10px;
  color: #f6efe2;
  background: rgba(255, 255, 255, 0.12);
}
.viewer-close:hover { background: rgba(255, 255, 255, 0.2); }
</style>
