/* SoundCloud's widget API, loaded once when first needed (the player and the playlist reader share it). */
export type ScSound = {id: number; title?: string; permalink_url?: string}
export type ScWidget = {
  play: () => void
  pause: () => void
  seekTo: (ms: number) => void
  setVolume: (v: number) => void
  bind: (ev: string, f: () => void) => void
  getCurrentSound: (f: (s: {title?: string} | null) => void) => void
  getSounds: (f: (s: ScSound[]) => void) => void
}
export type ScGlobal = {Widget: ((el: HTMLIFrameElement) => ScWidget) & {Events: Record<string, string>}}
let scApi: Promise<ScGlobal> | undefined
export function loadScApi(): Promise<ScGlobal> {
  scApi ??= new Promise((resolve, reject) => {
    const w = window as unknown as {SC?: ScGlobal}
    if (w.SC?.Widget) return resolve(w.SC)
    const tag = document.createElement('script')
    tag.src = 'https://w.soundcloud.com/player/api.js'
    tag.onload = () => (w.SC ? resolve(w.SC) : reject(new Error('SoundCloud player unavailable')))
    tag.onerror = () => {
      scApi = undefined
      reject(new Error('SoundCloud player unavailable'))
    }
    document.head.appendChild(tag)
  })
  return scApi
}
