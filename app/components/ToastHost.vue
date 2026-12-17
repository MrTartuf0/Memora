<script setup lang="ts">
const { toast } = useToast()
const { state } = useMemora()
</script>

<template>
  <div aria-live="polite" aria-atomic="true">
    <Transition name="next">
      <p v-if="toast.message" :key="toast.key" class="toast">{{ toast.message }}</p>
    </Transition>
    <p v-if="state.storageError" class="toast" role="alert">{{ state.storageError }}</p>
  </div>
</template>
