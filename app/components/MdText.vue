<script setup lang="ts">
const props = defineProps<{ text: string | undefined }>()
const html = computed(() => renderMarkdown(props.text))
</script>

<template>
  <div class="md" v-html="html" />
</template>
