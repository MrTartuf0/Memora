<script setup lang="ts">
const props = withDefaults(defineProps<{ label: string, confirmLabel?: string }>(), {
  confirmLabel: 'Tocca di nuovo per confermare',
})
const emit = defineEmits<{ confirm: [] }>()

const armed = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

function onClick() {
  if (armed.value) {
    clearTimeout(timer)
    armed.value = false
    emit('confirm')
    return
  }
  armed.value = true
  timer = setTimeout(() => { armed.value = false }, 4000)
}

onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <button type="button" class="btn btn-danger" :class="{ armed }" @click="onClick">
    <span aria-live="polite">{{ armed ? props.confirmLabel : props.label }}</span>
  </button>
</template>

<style scoped>
.armed {
  --edge: color-mix(in srgb, var(--pen-red) 70%, #000);
  background: var(--pen-red);
  border-color: var(--pen-red);
  color: #fff;
}
</style>
