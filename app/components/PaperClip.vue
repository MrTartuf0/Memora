<template>
  <!-- una graffetta di ottone: il filo piegato in tre curve -->
  <svg class="paper-clip" viewBox="0 0 24 68" aria-hidden="true" focusable="false">
    <path class="wire" d="M9 20V50A4 4 0 0 0 17 50V10A7 7 0 0 0 3 10V56A9 9 0 0 0 21 56V22" />
    <path class="shine" d="M9 20V50A4 4 0 0 0 17 50V10A7 7 0 0 0 3 10V56A9 9 0 0 0 21 56V22" />
  </svg>
</template>

<style scoped>
.paper-clip {
  width: 22px;
  height: auto;
  overflow: visible;
  filter: drop-shadow(1px 2px 1px rgba(40, 26, 8, 0.4));
}
.wire { fill: none; stroke: var(--brass); stroke-width: 2.6; stroke-linecap: round; }
.shine { fill: none; stroke: var(--brass-light); stroke-width: 0.9; stroke-linecap: round; opacity: 0.85; transform: translate(-0.45px, -0.3px); }
</style>
