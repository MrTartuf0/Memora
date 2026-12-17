<script setup lang="ts">
// Una matita meccanica da disegno tecnico in metallo, appoggiata sul tavolo.
// Disegno generico: nessun marchio.
const id = useId()
</script>

<template>
  <svg class="desk-pencil" viewBox="0 0 300 24" aria-hidden="true" focusable="false">
    <defs>
      <pattern :id="`knurl-${id}`" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="3" height="3" fill="#a9afb7" />
        <path d="M0 0H3M0 0V3" stroke="#6f757e" stroke-width="0.9" />
      </pattern>
      <linearGradient :id="`metal-${id}`" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#e9edf1" />
        <stop offset="0.45" stop-color="#b9bfc7" />
        <stop offset="1" stop-color="#7c838c" />
      </linearGradient>
    </defs>
    <!-- mina e puntale -->
    <rect x="0" y="11.4" width="3" height="1.2" fill="#3a3a3a" />
    <rect x="3" y="11" width="10" height="2" :fill="`url(#metal-${id})`" />
    <path d="M13 10.2 L34 5.8 V18.2 L13 13.8 Z" :fill="`url(#metal-${id})`" />
    <!-- impugnatura zigrinata -->
    <rect x="34" y="5.4" width="46" height="13.2" :fill="`url(#knurl-${id})`" />
    <rect x="34" y="5.4" width="46" height="4" fill="#fff" opacity="0.18" />
    <rect x="34" y="14.6" width="46" height="4" fill="#000" opacity="0.18" />
    <!-- corpo esagonale opaco: tre facce in vista -->
    <rect x="80" y="5.2" width="184" height="4.6" fill="#3b3e44" />
    <rect x="80" y="9.8" width="184" height="4.4" fill="#2a2c31" />
    <rect x="80" y="14.2" width="184" height="4.6" fill="#1a1b1f" />
    <rect x="80" y="5.4" width="184" height="0.8" fill="#fff" opacity="0.16" />
    <!-- clip -->
    <path d="M178 4.6 H252 Q256 4.6 256 7 V8 H252 V6.8 H178 Z" :fill="`url(#metal-${id})`" />
    <!-- tappo -->
    <rect x="264" y="5.6" width="26" height="12.8" rx="1.5" :fill="`url(#metal-${id})`" />
    <rect x="290" y="7.2" width="8" height="9.6" rx="3.2" fill="#2a2c31" />
  </svg>
</template>

<style scoped>
.desk-pencil {
  width: 100%;
  height: auto;
  overflow: visible;
  filter: drop-shadow(var(--pencil-shadow));
}
</style>
