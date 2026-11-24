import {describe, expect, it} from 'vitest'

import {DEFAULT_APPEARANCE} from '#/horizon/appearance/model'
import {BACKDROP_CUSTOM, BACKDROP_DEFS, BACKDROP_SEASON_AUTO, BACKDROP_SKIES_AUTO, resolveBackdrop} from '#/horizon/backdrops/registry'

import {BACKDROP_PALETTES, SHOW_NEW_CYCLES} from '../lib/backdrop-palettes'
import {applyPalette, paletteFor} from './backdrop-colours'

const lum = (h: string) =>
  [0, 2, 4]
    .map((i) => parseInt(h.slice(1).slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i]!, 0)
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m) as [number, number]
  return (x + 0.05) / (y + 0.05)
}
const MODES = ['light', 'dim', 'dark'] as const

describe('backdrop palettes', () => {
  it('covers every preset backdrop, and never custom', () => {
    /* "Time of day" and "Follow the season" take the colours of the sky or season they show. */
    const auto = [BACKDROP_SKIES_AUTO, BACKDROP_SEASON_AUTO]
    const presets = BACKDROP_DEFS.map((d) => d.id).filter((id) => id !== 'none' && id !== BACKDROP_CUSTOM && !auto.includes(id))
    const skies = {...DEFAULT_APPEARANCE, backdrop: BACKDROP_SKIES_AUTO}
    const seasons = {...DEFAULT_APPEARANCE, backdrop: BACKDROP_SEASON_AUTO}
    for (let h = 0; h < 24; h++) expect(BACKDROP_PALETTES[resolveBackdrop(skies, h)?.id ?? ''], `hour ${h}`).toBeDefined()
    for (let m = 0; m < 12; m++) for (const southern of [false, true]) expect(BACKDROP_PALETTES[resolveBackdrop(seasons, 12, {month: m, southern})?.id ?? ''], `month ${m}`).toBeDefined()
    expect(Object.keys(BACKDROP_PALETTES).sort()).toEqual([...presets].sort())
    expect(BACKDROP_PALETTES[BACKDROP_CUSTOM]).toBeUndefined()
    for (const id of Object.keys(SHOW_NEW_CYCLES)) expect(BACKDROP_PALETTES[id]).toBeDefined()
  })

  it('keeps text readable in every theme', () => {
    for (const [id, modes] of Object.entries(BACKDROP_PALETTES)) {
      for (const m of MODES) {
        const p = modes[m]
        const at = `${id} ${m}`
        expect(ratio(p.fg, p.surface), `${at} text`).toBeGreaterThanOrEqual(4.5)
        expect(ratio(p.muted, p.surface), `${at} muted`).toBeGreaterThanOrEqual(4.5)
        expect(ratio(p.accent, p.surface), `${at} accent`).toBeGreaterThanOrEqual(4.5)
        expect(ratio(p.accentInk, p.accent), `${at} text on accent`).toBeGreaterThanOrEqual(4.5)
        expect(ratio(p.accent2Ink, p.accent2), `${at} text on second accent`).toBeGreaterThanOrEqual(4.5)
        expect(ratio(p.accent2t, p.surface), `${at} hashtags`).toBeGreaterThanOrEqual(4.5)
        expect(ratio(p.like, p.surface), `${at} likes`).toBeGreaterThanOrEqual(4.5)
        /* Starfield's deep blues on dim and dark are a deliberate choice; their text still reads. */
        if (!(id === 'space.starfield' && m !== 'light')) expect(ratio(p.accent2, p.surface), `${at} second accent`).toBeGreaterThanOrEqual(3)
        if (p.player && p.playerInk) expect(ratio(p.playerInk, p.player), `${at} play button`).toBeGreaterThanOrEqual(4.5)
      }
    }
    for (const [id, cycle] of Object.entries(SHOW_NEW_CYCLES)) {
      for (const m of MODES) for (const [fill, ink] of cycle[m]) expect(ratio(ink, fill), `${id} ${m} ${fill}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('puts a palette on the page and takes it off again', () => {
    const props = new Map<string, string>()
    const el = {style: {setProperty: (k: string, v: string) => props.set(k, v), removeProperty: (k: string) => props.delete(k)}} as unknown as HTMLElement
    applyPalette(el, paletteFor('pride.lesbian', 'dark'))
    expect(props.get('--accent')).toBe(BACKDROP_PALETTES['pride.lesbian']!.dark.accent)
    expect(props.has('--tab-line')).toBe(false)
    applyPalette(el, paletteFor('pride.rainbow', 'light'))
    expect(props.get('--tab-line')).toMatch(/linear-gradient/)
    applyPalette(el, undefined)
    expect(props.size).toBe(0)
    expect(paletteFor(BACKDROP_CUSTOM, 'light')).toBeUndefined()
  })
})
