// Registra il service worker solo nella versione pubblicata: in sviluppo darebbe file vecchi in cache.
export default defineNuxtPlugin(() => {
  if (import.meta.dev || !('serviceWorker' in navigator)) return

  const register = async () => {
    try {
      await navigator.serviceWorker.register('/sw.js')
      const reg = await navigator.serviceWorker.ready
      // i file caricati prima dell'attivazione non passano dal service worker: glieli segnalo
      const urls = performance.getEntriesByType('resource')
        .map(e => e.name)
        .filter(u => u.startsWith(`${location.origin}/_nuxt/`))
      // gli schemi dei mazzi della repo: così si vedono anche offline, prima ancora di aprirli
      const images = new Set<string>()
      for (const deck of useMemora().decks.value) {
        for (const card of deck.cards) {
          const src = card.image?.src
          if (src && isRepoImage(src)) images.add(`${location.origin}${src}`)
        }
      }
      reg.active?.postMessage({ type: 'precache', urls: [...urls, ...images] })
    }
    catch {
      // senza service worker l'app funziona lo stesso, solo non offline
    }
  }

  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
})
