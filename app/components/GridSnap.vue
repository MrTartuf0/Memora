<script setup lang="ts">
/*
 * Un oggetto appoggiato sulla carta a puntini (una stampa, un elenco di tasti) occupa sempre un numero intero
 * di righe della griglia: sotto aggiunge lo spazio che manca alla riga successiva. Così il testo che viene dopo
 * ricomincia tra due file di puntini, qualunque sia l'altezza dell'oggetto.
 */
const el = ref<HTMLElement | null>(null)
let observer: ResizeObserver | null = null

function snap(borderBox?: number) {
  const node = el.value
  if (!node) return
  const grid = parseFloat(getComputedStyle(node).getPropertyValue('--grid')) || 28
  const added = parseFloat(node.style.paddingBottom) || 0
  // altezza "di layout", senza le trasformazioni delle animazioni (offsetHeight è arrotondata: serve solo all'inizio)
  const natural = (borderBox ?? node.offsetHeight) - added
  let extra = (grid - (natural % grid)) % grid
  if (extra < 0.5 || grid - extra < 0.5) extra = 0
  node.style.paddingBottom = `${extra.toFixed(2)}px`
}

onMounted(() => {
  snap()
  // si osserva il contenuto: lo spazio aggiunto sotto non lo cambia, quindi niente rimbalzi
  observer = new ResizeObserver((entries) => {
    for (const entry of entries) snap(entry.borderBoxSize?.[0]?.blockSize)
  })
  if (el.value) observer.observe(el.value)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div ref="el" class="grid-snap"><slot /></div>
</template>

<style scoped>
/* contiene i margini di quello che c'è dentro: l'altezza misurata è quella vera */
.grid-snap { display: flow-root; }
</style>
