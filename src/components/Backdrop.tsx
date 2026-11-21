import {createEffect, createMemo, createSignal, onCleanup, Show} from 'solid-js'

import {type Appearance} from '#/horizon/appearance/model'
import {compileBackdrop} from '#/horizon/backdrops/compile'
import {cssLayers} from '#/horizon/backdrops/css'
import {resolveBackdrop} from '#/horizon/backdrops/registry'
import {softnessAmount} from '#/horizon/backdrops/softness'
import {BACKDROPS} from '#/horizon/switches'

import {settings} from '../state/settings'

type ThemeName = 'light' | 'dim' | 'dark'

/*
 * The backdrop as one fixed layer behind the page, painted with the shared code's
 * compiler and web painter, from Zenith's own settings (not
 * the shared code's, while the client is built). Softness and grain are applied as
 * the shared active.ts applies them. It also sets the page theme (light,
 * dark, dim). "Time of day" and "Follow the season" are re-resolved every
 * few minutes.
 */
const RESOLVE_EVERY_MS = 5 * 60_000

function usePrefersDark() {
  const query = window.matchMedia('(prefers-color-scheme: dark)')
  const [dark, setDark] = createSignal(query.matches)
  const on = (e: MediaQueryListEvent) => setDark(e.matches)
  query.addEventListener('change', on)
  onCleanup(() => query.removeEventListener('change', on))
  return dark
}

function useViewport() {
  const read = () => ({width: Math.max(1, Math.round(window.innerWidth)), height: Math.max(1, Math.round(window.innerHeight))})
  const [frame, setFrame] = createSignal(read(), {equals: (a, b) => a.width === b.width && a.height === b.height})
  let raf = 0
  const on = () => {
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(() => setFrame(read()))
  }
  window.addEventListener('resize', on)
  onCleanup(() => {
    window.removeEventListener('resize', on)
    cancelAnimationFrame(raf)
  })
  return frame
}

function themeFor(appearance: Appearance | null | undefined, prefersDark: boolean): ThemeName {
  const mode = appearance?.colorMode ?? 'system'
  const dark = mode === 'dark' || (mode === 'system' && prefersDark)
  return dark ? (appearance?.darkTheme ?? 'dark') : 'light'
}

export function Backdrop() {
  const prefersDark = usePrefersDark()
  const frame = useViewport()
  const [tick, setTick] = createSignal(0)
  const timer = setInterval(() => setTick((n) => n + 1), RESOLVE_EVERY_MS)
  onCleanup(() => clearInterval(timer))

  const current = () => settings.appearance
  const theme = createMemo(() => themeFor(current(), prefersDark()))

  createEffect(() => {
    document.documentElement.dataset.theme = theme()
  })
  onCleanup(() => {
    delete document.documentElement.dataset.theme
  })

  const style = createMemo(() => {
    void tick()
    const a = current()
    if (!BACKDROPS || !a) return undefined
    const resolved = resolveBackdrop(a, undefined, {month: new Date().getMonth(), southern: settings.southern})
    if (!resolved) return undefined
    /* the device's softness for this theme, and grain. */
    const soften = softnessAmount(settings.softness, theme())
    const def = soften > 0 || settings.grain ? {...resolved, ...(soften > 0 ? {soften} : {}), ...(settings.grain ? {grain: true} : {})} : resolved
    const compiled = compileBackdrop(def, theme(), frame())
    if (!compiled) return undefined
    const css = cssLayers(compiled, frame())
    return {
      'background-image': css.backgroundImage,
      'background-size': css.backgroundSize,
      'background-position': css.backgroundPosition,
      'background-repeat': css.backgroundRepeat,
      'background-color': css.backgroundColor,
    }
  })

  return (
    <Show when={style()}>
      {(s) => <div class="backdrop" aria-hidden="true" style={s()} />}
    </Show>
  )
}
