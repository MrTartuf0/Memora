import { ref } from 'vue'

/*
 * Aspetto dell'app: automatico (come il telefono), chiaro o scuro.
 * La scelta resta sul dispositivo. Uno script nell'<head> (nuxt.config.ts) la applica
 * prima che la pagina compaia, così non si vede un lampo del tema sbagliato.
 */

export type ThemePref = 'auto' | 'light' | 'dark'

const KEY = 'memora:v1:theme'
const COLORS = { light: '#dcc39d', dark: '#24180f' } as const

const pref = ref<ThemePref>('auto')
const resolved = ref<'light' | 'dark'>('light')
let media: MediaQueryList | null = null
let started = false

function apply() {
  const dark = pref.value === 'dark' || (pref.value === 'auto' && !!media?.matches)
  resolved.value = dark ? 'dark' : 'light'
  document.documentElement.setAttribute('data-theme', resolved.value)
  // colore della barra del browser e della barra di stato
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    const natural = (m.getAttribute('media') ?? '').includes('dark') ? COLORS.dark : COLORS.light
    m.setAttribute('content', pref.value === 'auto' ? natural : COLORS[resolved.value])
  })
}

export function useTheme() {
  if (!started && typeof window !== 'undefined') {
    started = true
    try {
      const saved = localStorage.getItem(KEY)
      if (saved === 'light' || saved === 'dark') pref.value = saved
    }
    catch { /* senza localStorage resta automatico */ }
    media = window.matchMedia('(prefers-color-scheme: dark)')
    media.addEventListener?.('change', apply)
    apply()
  }

  function set(value: ThemePref) {
    pref.value = value
    try {
      if (value === 'auto') localStorage.removeItem(KEY)
      else localStorage.setItem(KEY, value)
    }
    catch { /* la scelta vale finché la pagina resta aperta */ }
    apply()
  }

  return { pref, resolved, set }
}
