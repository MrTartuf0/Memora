// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-12-01',

  // App interamente client-side: i mazzi arrivano dalla cartella decks/ al momento della build,
  // progressi e modifiche restano nel browser (localStorage).
  ssr: false,

  devtools: { enabled: false },

  // Una sola famiglia (Source) in tre tagli: Serif per il materiale stampato sulle schede,
  // Sans per l'interfaccia, Code per i comandi. Caveat solo per la calligrafia dei post-it.
  css: [
    '@fontsource-variable/source-serif-4/opsz.css',
    '@fontsource-variable/source-serif-4/opsz-italic.css',
    '@fontsource-variable/source-sans-3',
    '@fontsource-variable/source-code-pro',
    '@fontsource-variable/caveat',
    '~/assets/css/main.css',
  ],

  app: {
    head: {
      htmlAttrs: { lang: 'it' },
      title: 'Memora',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'description', content: 'Le tue flashcard: ripetizione spaziata, ripasso e simulazione orale.' },
        { name: 'theme-color', content: '#dcc39d', media: '(prefers-color-scheme: light)' },
        { name: 'theme-color', content: '#24180f', media: '(prefers-color-scheme: dark)' },
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
        { name: 'mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-status-bar-style', content: 'default' },
        { name: 'apple-mobile-web-app-title', content: 'Memora' },
      ],
      script: [
        {
          // applica il tema scelto prima che la pagina compaia (vedi app/composables/useTheme.ts)
          innerHTML: "(function(){try{var t=localStorage.getItem('memora:v1:theme');var d=t==='dark'||(t!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.setAttribute('data-theme',d?'dark':'light')}catch(e){}})()",
          tagPosition: 'head',
        },
      ],
      link: [
        { rel: 'manifest', href: '/manifest.webmanifest' },
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'icon', type: 'image/png', sizes: '192x192', href: '/icon-192.png' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      ],
    },
  },
})
