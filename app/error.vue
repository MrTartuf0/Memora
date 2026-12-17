<script setup lang="ts">
import type { NuxtError } from '#app'

defineProps<{ error: NuxtError }>()
</script>

<template>
  <main class="page">
    <h1 class="page-title">Pagina non trovata</h1>
    <p class="lead">Questo indirizzo non porta a nessun mazzo. Torna all'elenco e riparti da lì.</p>
    <p><button class="btn btn-primary" type="button" @click="clearError({ redirect: '/' })">Vai ai mazzi</button></p>
  </main>
</template>
