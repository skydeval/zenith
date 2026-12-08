import {createEffect, createMemo, createSignal, onCleanup, Show} from 'solid-js'

import {compileBackdrop} from '#/horizon/backdrops/compile'
import {cssLayers} from '#/horizon/backdrops/css'
import {BACKDROP_CUSTOM, resolveBackdrop} from '#/horizon/backdrops/registry'
import {softnessAmount} from '#/horizon/backdrops/softness'
import {BACKDROPS} from '#/horizon/switches'

import {applyPalette, paletteFor, setActiveBackdropColours} from '../state/backdrop-colours'
import {settings} from '../state/settings'
import {theme} from '../state/theme'
import {appearance} from '../state/appearance'
import {followThemeInSystemBars} from '../lib/system-bars'
import {startAppLinks} from '../lib/app-links'
import {startAppPush} from '../lib/app-push'

/*
 * The backdrop as one fixed layer behind the page, painted with the core
 * backdrop compiler and web painter, from Zenith's own settings.
 * Softness and grain are applied as active.ts applies them. It also puts the theme, font and font
 * size on the page. "Time of day" and "Follow the season" are re-resolved
 * every few minutes.
 */
const RESOLVE_EVERY_MS = 5 * 60_000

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

export function Backdrop() {
  followThemeInSystemBars()
  startAppLinks()
  startAppPush()
  const frame = useViewport()
  const [tick, setTick] = createSignal(0)
  const timer = setInterval(() => setTick((n) => n + 1), RESOLVE_EVERY_MS)
  onCleanup(() => clearInterval(timer))

  createEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme()
    root.dataset.font = appearance().font ?? 'theme'
    root.dataset.fontSize = appearance().fontSize ?? 'default'
    /* Accessibility settings, read by the stylesheet. */
    root.dataset.motion = settings.reduceMotion === 'on' ? 'reduce' : 'system'
    root.dataset.underlineLinks = settings.underlineLinks ? 'all' : 'text'
    root.dataset.contrast = settings.increaseContrast ? 'more' : 'normal'
    root.dataset.textScale = settings.textScale
    root.dataset.songScroll = settings.scrollSongTitle ? 'on' : 'off'
  })
  onCleanup(() => {
    const root = document.documentElement
    delete root.dataset.theme
    delete root.dataset.font
    delete root.dataset.fontSize
    delete root.dataset.motion
    delete root.dataset.underlineLinks
    delete root.dataset.contrast
    delete root.dataset.textScale
    delete root.dataset.songScroll
  })

  /*
   * The backdrop's own colours on buttons, tabs, badges and the player,
   * unless turned off; never a custom backdrop's (that gets its own
   * treatment later). "Time of day" and "Follow the season" take the sky's
   * or season's colours as they change.
   */
  const colourId = createMemo(() => {
    void tick()
    const a = appearance()
    if (settings.matchBackdrop === false || a.backdrop === BACKDROP_CUSTOM) return undefined
    return resolveBackdrop(a, undefined, {month: new Date().getMonth(), southern: settings.southern})?.id
  })
  createEffect(() => {
    const id = colourId()
    const mode = theme()
    const palette = paletteFor(id, mode)
    applyPalette(document.documentElement, palette)
    setActiveBackdropColours(palette && id ? {id, mode} : undefined)
  })
  onCleanup(() => {
    applyPalette(document.documentElement, undefined)
    setActiveBackdropColours(undefined)
  })

  const style = createMemo(() => {
    void tick()
    const a = appearance()
    if (!BACKDROPS) return undefined
    const resolved = resolveBackdrop(a, undefined, {month: new Date().getMonth(), southern: settings.southern})
    if (!resolved) return undefined
    /* The device's softness for this theme, and grain, as active.ts applies them. */
    const soften = softnessAmount(settings.softness, theme())
    const def =
      soften > 0 || settings.grain ? {...resolved, ...(soften > 0 ? {soften} : {}), ...(settings.grain ? {grain: true} : {})} : resolved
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
