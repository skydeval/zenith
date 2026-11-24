import {createRoot, createSignal} from 'solid-js'

import {BACKDROP_PALETTES, type BackdropPalette, type PaletteMode, SHOW_NEW_CYCLES, type ShowNewCycle} from '../lib/backdrop-palettes'

/*
 * The backdrop's own colours on the page: each preset backdrop brings its
 * accents, tinted columns and player colours, in light, dim and dark
 * (lib/backdrop-palettes.ts). They're CSS custom properties set on the
 * root over the theme's own, so turning "Match colours to backdrop" off,
 * choosing None or a custom backdrop puts the theme's colours straight
 * back. Custom backdrops get their own treatment later.
 */
const VARS: [keyof BackdropPalette, string][] = [
  ['bg', '--bg'],
  ['surface', '--surface'],
  ['fg', '--fg'],
  ['muted', '--muted'],
  ['line', '--line'],
  ['accent', '--accent'],
  ['accentInk', '--accent-ink'],
  ['accent2', '--accent2'],
  ['accent2Ink', '--accent2-ink'],
  ['accent2t', '--accent2-text'],
  ['like', '--like'],
  ['repost', '--repost'],
  ['quote', '--quote'],
  ['player', '--player'],
  ['playerInk', '--player-ink'],
  ['playEdge', '--play-edge'],
  ['playerEdge', '--player-edge'],
  ['playerRing', '--player-ring'],
  ['playerEdgeImg', '--player-edge-img'],
  ['primaryBg', '--primary-bg'],
  ['primaryInk', '--primary-ink'],
  ['primaryEdge', '--primary-edge'],
  ['tabLine', '--tab-line'],
]

/** The palette for a backdrop (by its resolved id) in a theme, if it has one. */
export function paletteFor(id: string | undefined, mode: PaletteMode): BackdropPalette | undefined {
  return id ? BACKDROP_PALETTES[id]?.[mode] : undefined
}

/** Puts a palette's colours on the element, or takes them all off (undefined). */
export function applyPalette(el: HTMLElement, p: BackdropPalette | undefined) {
  for (const [key, name] of VARS) {
    const v = p?.[key]
    if (v) el.style.setProperty(name, v)
    else el.style.removeProperty(name)
  }
}

const state = createRoot(() => {
  const [active, setActive] = createSignal<{id: string; mode: PaletteMode}>()
  const STEP_KEY = 'horizon-solid:show-new-step'
  const readStep = () => {
    try {
      const n = Number(localStorage.getItem(STEP_KEY))
      return Number.isInteger(n) && n >= 0 ? n : 0
    } catch {
      return 0
    }
  }
  const [step, setStep] = createSignal(readStep())
  return {active, setActive, step, setStep, STEP_KEY}
})

/** The backdrop whose colours are on the page now, and in which theme (undefined: the theme's own). */
export const activeBackdropColours = state.active
export const setActiveBackdropColours = state.setActive

/** "Show N new"'s colour now, where the backdrop steps through its colours: [fill, text, edge?]. */
export function showNewColour(): [string, string, string | undefined] | undefined {
  const a = state.active()
  const cycle: ShowNewCycle | undefined = a && SHOW_NEW_CYCLES[a.id]
  if (!a || !cycle) return undefined
  const list = cycle[a.mode]
  if (!list?.length) return undefined
  const [fill, ink] = list[state.step() % list.length]!
  return [fill, ink, cycle.edge?.[a.mode]]
}

/** Moves "Show N new" on to its next colour (each time it appears), remembered on this device. */
export function nextShowNewColour() {
  const n = state.step() + 1
  state.setStep(n)
  try {
    localStorage.setItem(state.STEP_KEY, String(n % 840))
  } catch {
    /* Storage blocked: it carries on from here this visit. */
  }
}
