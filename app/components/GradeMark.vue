<script setup lang="ts">
import type { Grade } from '~/utils/types'

/*
 * Il segno a penna rossa che il maestro lascia sul quaderno:
 * fiore (Facile), cerchio (Bene), triangolo (Difficile), croce (Di nuovo).
 * I tratti si disegnano uno dopo l'altro, come fatti a mano.
 */
const props = defineProps<{ grade: Grade }>()

type Stroke = { d: string, dur: number, delay: number }

const C = 60 // centro del riquadro 120×120

function path(points: [number, number][]) {
  return `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`
}

/** un giro di penna attorno al centro: raggio da r0 a r1, con un leggero tremolio della mano */
function loop(r0: number, r1: number, start: number, turns: number, wobble = 0, squash = 0.93, steps = 90) {
  const out: [number, number][] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const a = start + t * turns * Math.PI * 2
    const r = r0 + (r1 - r0) * t + wobble * Math.sin(a * 5)
    out.push([C + r * Math.cos(a), C + r * Math.sin(a) * squash])
  }
  return path(out)
}

/** il bordo a petali del fiore: sette petali tondi attorno alla spirale */
function petals() {
  const out: [number, number][] = []
  const steps = 220
  const start = -Math.PI / 2
  for (let i = 0; i <= steps; i++) {
    const a = start + (i / steps) * (Math.PI * 2 + 0.12)
    const r = 35 + 15 * Math.abs(Math.sin(3.5 * (a - start)))
    out.push([C + r * Math.cos(a), C + r * Math.sin(a)])
  }
  return path(out)
}

const STROKES: Record<Grade, Stroke[]> = {
  4: [
    { d: loop(3, 22, -Math.PI / 2, 2.1, 0, 0.95, 110), dur: 0.24, delay: 0 },
    { d: petals(), dur: 0.42, delay: 0.2 },
  ],
  3: [{ d: loop(44, 37, -2.45, 1.09, 1.2, 0.9), dur: 0.36, delay: 0 }],
  2: [{ d: 'M60 17Q80 54 103 95Q61 98 17 93Q37 57 64 23', dur: 0.36, delay: 0 }],
  1: [
    { d: 'M27 26Q58 58 95 96', dur: 0.17, delay: 0 },
    { d: 'M95 25Q60 60 25 94', dur: 0.17, delay: 0.21 },
  ],
}

const NAMES: Record<Grade, string> = { 4: 'fiore', 3: 'cerchio', 2: 'triangolo', 1: 'croce' }
const strokes = computed(() => STROKES[props.grade])
</script>

<template>
  <svg class="grade-mark" :data-mark="NAMES[grade]" viewBox="0 0 120 120" aria-hidden="true">
    <path
      v-for="(s, i) in strokes"
      :key="`${grade}-${i}`"
      :d="s.d"
      pathLength="1"
      :style="{ animationDuration: `${s.dur}s`, animationDelay: `${s.delay}s` }"
    />
  </svg>
</template>

<style scoped>
.grade-mark {
  display: block;
  overflow: visible;
  pointer-events: none;
}
path {
  fill: none;
  stroke: var(--pen-red);
  stroke-width: var(--mark-width, 6);
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 1;
  animation-name: draw;
  animation-timing-function: cubic-bezier(0.45, 0.05, 0.3, 1);
  animation-fill-mode: both;
}
/* prima che la penna tocchi il foglio il tratto non c'è; poi corre fino in fondo */
@keyframes draw {
  0% { stroke-dashoffset: 1; opacity: 0; }
  1% { opacity: 1; }
  100% { stroke-dashoffset: 0; opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  path { animation: none; stroke-dashoffset: 0; }
}
</style>
