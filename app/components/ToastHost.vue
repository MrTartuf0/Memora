<script setup lang="ts">
const { toast } = useToast()
const { state } = useMemora()
</script>

<template>
  <div aria-live="polite" aria-atomic="true">
    <Transition name="drop">
      <PostIt v-if="toast.message" :key="toast.key" class="toast" :tilt="-1.5">{{ toast.message }}</PostIt>
    </Transition>
    <PostIt v-if="state.storageError" class="toast" color="pink" :tilt="1" role="alert">{{ state.storageError }}</PostIt>
  </div>
</template>
