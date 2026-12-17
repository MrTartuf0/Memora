import { onBeforeUnmount, ref } from 'vue'

/*
 * Registratore per la simulazione orale: rispondi a voce, poi ti riascolti.
 * Le registrazioni restano solo in memoria e spariscono quando chiudi la simulazione.
 */

export type RecorderError = 'denied' | 'unavailable'

const TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus']

export function useRecorder() {
  const supported = typeof window !== 'undefined'
    && !!navigator.mediaDevices?.getUserMedia
    && typeof MediaRecorder !== 'undefined'
  const recording = ref(false)
  const seconds = ref(0)

  let recorder: MediaRecorder | null = null
  let stream: MediaStream | null = null
  let chunks: Blob[] = []
  let timer: ReturnType<typeof setInterval> | undefined
  let started = 0
  let finish: ((take: { blob: Blob, seconds: number } | null) => void) | null = null

  function release() {
    clearInterval(timer)
    timer = undefined
    recording.value = false
    stream?.getTracks().forEach(t => t.stop())
    stream = null
    recorder = null
  }

  /** Inizia a registrare; restituisce un errore se il microfono non c'è o il permesso è negato. */
  async function start(): Promise<RecorderError | null> {
    if (!supported) return 'unavailable'
    if (recording.value) return null
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    }
    catch (e) {
      const name = (e as DOMException)?.name
      return name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable'
    }
    const mimeType = TYPES.find(t => MediaRecorder.isTypeSupported?.(t))
    try {
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
    }
    catch {
      release()
      return 'unavailable'
    }
    chunks = []
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
    recorder.onstop = () => {
      const type = recorder?.mimeType || mimeType || 'audio/webm'
      const secs = Math.max(1, Math.round((Date.now() - started) / 1000))
      const blob = chunks.length ? new Blob(chunks, { type }) : null
      release()
      finish?.(blob ? { blob, seconds: secs } : null)
      finish = null
    }
    recorder.start()
    started = Date.now()
    recording.value = true
    seconds.value = 0
    timer = setInterval(() => { seconds.value = Math.round((Date.now() - started) / 1000) }, 500)
    return null
  }

  /** Ferma la registrazione e restituisce l'audio (null se non stava registrando). */
  function stop(): Promise<{ blob: Blob, seconds: number } | null> {
    if (!recorder || recorder.state === 'inactive') return Promise.resolve(null)
    return new Promise((resolve) => {
      finish = resolve
      recorder!.stop()
    })
  }

  onBeforeUnmount(() => {
    finish = null
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    release()
  })

  return { supported, recording, seconds, start, stop }
}

/** 75 → "1:15" */
export function formatClock(total: number): string {
  return `${Math.floor(total / 60)}:${String(Math.floor(total % 60)).padStart(2, '0')}`
}
