import {createRoot, createSignal} from 'solid-js'

/*
 * Readable text for a labeler's coloured labels (WCAG 1.4.3, 4.5:1). The
 * outline and soft looks mix the label's colour with the text colour; with
 * a light colour on a light theme (yellow) or a dark one on a dark theme
 * (navy) that mix can't be read. This works out the mix actually shown
 * against the theme's current surface (a backdrop's own surface included,
 * read as it is, never changed) and moves it toward the text colour until
 * it reads. Filled labels get black or white, whichever reads better.
 */

type RGB = [number, number, number]

const MIN = 4.5

function lin(v: number) {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
function lum([r, g, b]: RGB) {
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}
export function contrast(a: RGB, b: RGB) {
  const x = lum(a)
  const y = lum(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
/** `a` at `p` (0..1) mixed with `b`, in sRGB, as CSS color-mix(in srgb) does. */
function mix(a: RGB, b: RGB, p: number): RGB {
  return [a[0] * p + b[0] * (1 - p), a[1] * p + b[1] * (1 - p), a[2] * p + b[2] * (1 - p)]
}
export function hexRgb(hex: string): RGB {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
}
function css([r, g, b]: RGB) {
  return `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)})`
}

/** A computed colour ("rgb(…)", "rgba(…)" or "color(srgb …)") as 0..255 channels. */
function parse(s: string): RGB | undefined {
  const srgb = s.match(/color\(srgb\s+([\d.e+-]+)\s+([\d.e+-]+)\s+([\d.e+-]+)/)
  if (srgb) return [Number(srgb[1]) * 255, Number(srgb[2]) * 255, Number(srgb[3]) * 255]
  const rgb = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/)
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
  return undefined
}

/* The theme's surface and text colours, read again whenever the theme or a backdrop changes them. */
const theme = createRoot(() => {
  const [tick, setTick] = createSignal(0)
  if (typeof window !== 'undefined' && typeof MutationObserver !== 'undefined') {
    const bump = () => setTick((t) => t + 1)
    new MutationObserver(bump).observe(document.documentElement, {attributes: true, attributeFilter: ['style', 'class', 'data-theme', 'data-contrast']})
    for (const q of ['(prefers-color-scheme: dark)', '(prefers-contrast: more)']) window.matchMedia?.(q).addEventListener?.('change', bump)
  }
  return {tick}
})

let probe: HTMLElement | undefined
let cached: {tick: number; surface: RGB; fg: RGB} | undefined
function colours() {
  const tick = theme.tick()
  if (cached?.tick === tick) return cached
  let surface: RGB = [255, 255, 255]
  let fg: RGB = [20, 24, 34]
  if (typeof document !== 'undefined' && document.body) {
    if (!probe) {
      probe = document.createElement('span')
      probe.setAttribute('aria-hidden', 'true')
      probe.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden;color:var(--fg);background-color:var(--surface)'
    }
    if (!probe.isConnected) document.body.appendChild(probe)
    const cs = getComputedStyle(probe)
    surface = parse(cs.backgroundColor) ?? surface
    fg = parse(cs.color) ?? fg
  }
  cached = {tick, surface, fg}
  return cached
}

export type LabelInk = {outline: string; soft: string; solid: string}

const memo = new Map<string, LabelInk>()
let memoTick = -1

/** Text colours for a label colour (#rrggbb) in each look, readable on the current surface. Reactive. */
export function labelInk(hex: string): LabelInk {
  const {tick, surface, fg} = colours()
  if (tick !== memoTick) {
    memo.clear()
    memoTick = tick
  }
  const hit = memo.get(hex)
  if (hit) return hit
  const lc = hexRgb(hex)
  /* Start at the look's own mix and step toward the text colour until it reads. */
  const settle = (start: number, bg: RGB) => {
    let p = start
    let text = mix(lc, fg, p)
    while (contrast(text, bg) < MIN && p > 0) {
      p = Math.max(0, p - 0.05)
      text = mix(lc, fg, p)
    }
    return css(text)
  }
  const black: RGB = [0, 0, 0]
  const white: RGB = [255, 255, 255]
  const out: LabelInk = {
    outline: settle(0.7, surface),
    /* Soft sits on a 16% tint of its colour over the surface. */
    soft: settle(0.55, mix(lc, surface, 0.16)),
    solid: contrast(black, lc) >= contrast(white, lc) ? '#000' : '#fff',
  }
  memo.set(hex, out)
  return out
}
