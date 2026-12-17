// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-12-01',

  // App interamente client-side: i mazzi arrivano dalla cartella decks/ al momento della build,
  // progressi e modifiche restano nel browser (localStorage).
  ssr: false,

  devtools: { enabled: false },

  css: [
    '@fontsource-variable/atkinson-hyperlegible-next',
    '@fontsource-variable/literata',
    '@fontsource/atkinson-hyperlegible-mono/400.css',
    '~/assets/css/main.css',
  ],

  app: {
    head: {
      htmlAttrs: { lang: 'it' },
      title: 'Memora',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'description', content: 'Le tue flashcard: ripetizione spaziata, ripasso e simulazione orale.' },
        { name: 'theme-color', content: '#b4c6dd', media: '(prefers-color-scheme: light)' },
        { name: 'theme-color', content: '#131b2a', media: '(prefers-color-scheme: dark)' },
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
        { name: 'mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-status-bar-style', content: 'default' },
        { name: 'apple-mobile-web-app-title', content: 'Memora' },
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
