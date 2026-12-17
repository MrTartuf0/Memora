<script setup lang="ts">
withDefaults(defineProps<{
  color?: 'yellow' | 'pink' | 'green' | 'blue' | 'orange'
  /** inclinazione in gradi */
  tilt?: number
}>(), { color: 'yellow', tilt: -2 })
</script>

<template>
  <div class="postit" :data-color="color" :style="{ '--tilt': `${tilt}deg` }">
    <slot />
  </div>
</template>
