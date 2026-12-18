<script setup lang="ts">
import type { CardImage } from '~/utils/types'

/* Un'immagine sulla carta: una stampa con il bordo bianco, fissata con un pezzo di scotch. */

const props = withDefaults(defineProps<{
  image: CardImage
  /** card = sulla carta; thumb = anteprima piccola nell'editor */
  size?: 'card' | 'thumb'
  /** inclinazione in gradi */
  tilt?: number
}>(), { size: 'card', tilt: -0.8 })

const emit = defineEmits<{ open: [url: string] }>()

const url = ref<string | null>(null)
const failed = ref(false)

watch(() => props.image.src, async (src) => {
  failed.value = false
  url.value = null
  const resolved = await resolveImageSrc(src)
  if (src !== props.image.src) return
  if (resolved) url.value = resolved
  else failed.value = true
}, { immediate: true })

const label = computed(() => props.image.caption
  ? `Immagine: ${props.image.caption}. Tocca per ingrandirla`
  : 'Immagine della carta: tocca per ingrandirla')
</script>

<template>
  <figure class="print" :class="`print-${size}`" :style="{ '--tilt': `${tilt}deg` }">
    <span class="tape" aria-hidden="true" />
    <button v-if="url && !failed" type="button" class="print-photo" :aria-label="label" @click.stop="emit('open', url)">
      <img :src="url" :alt="image.caption || ''" @error="failed = true">
    </button>
    <p v-else-if="failed" class="print-missing">Immagine non disponibile su questo dispositivo</p>
    <span v-else class="print-loading" aria-hidden="true" />
    <figcaption v-if="image.caption" class="print-caption">{{ image.caption }}</figcaption>
  </figure>
</template>

<style scoped>
.print {
  position: relative;
  margin: 0;
  padding: 7px 7px 8px;
  background: var(--print);
  box-shadow: var(--lift-1);
  transform: rotate(var(--tilt));
}
.print-thumb { width: 132px; padding: 5px 5px 6px; }

/* lo scotch: semitrasparente, con i bordi strappati */
.tape {
  position: absolute;
  z-index: 1;
  top: -11px;
  left: 50%;
  width: 86px;
  height: 24px;
  margin-left: -43px;
  /* nastro washi: il colore del mazzo, semitrasparente, a righine */
  background:
    repeating-linear-gradient(-45deg, rgba(255, 255, 255, 0.3) 0 4px, transparent 4px 9px),
    color-mix(in srgb, var(--deck, var(--tape)) 60%, transparent);
  box-shadow: 0 1px 1px rgba(60, 40, 10, 0.12);
  transform: rotate(-2.5deg);
  clip-path: polygon(0 6%, 4% 0, 9% 10%, 14% 2%, 20% 8%, 100% 0, 97% 22%, 100% 46%, 96% 70%, 100% 96%, 92% 90%, 86% 100%, 80% 92%, 0 100%, 3% 74%, 0 50%, 4% 28%);
}
.print-thumb .tape { width: 58px; height: 18px; margin-left: -29px; top: -9px; }

.print-photo {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  cursor: zoom-in;
}
.print-photo img {
  display: block;
  width: 100%;
  height: auto;
  /* il bianco dell'immagine prende la luce della stanza, come la carta */
  mix-blend-mode: multiply;
}

.print-loading {
  display: block;
  aspect-ratio: 4 / 3;
  background: color-mix(in srgb, var(--paper-edge) 40%, var(--print));
}
.print-missing {
  margin: 0;
  padding: 18px 12px;
  border: 1.5px dashed var(--paper-edge);
  color: var(--ink-faint);
  font-size: 0.85rem;
  text-align: center;
}
.print-thumb .print-missing { padding: 10px 6px; font-size: 0.75rem; }

/* la didascalia scritta a mano sul bordo della stampa */
.print-caption {
  margin: 6px 2px 0;
  color: var(--pen);
  font-family: var(--font-hand);
  font-size: 1.25rem;
  font-weight: 550;
  line-height: 1.1;
}
.print-thumb .print-caption { font-size: 1rem; }
</style>
