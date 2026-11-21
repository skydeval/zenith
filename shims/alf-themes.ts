/*
 * `#/alf/themes` without @bsky.app/alf's top-level entry, which pulls in
 * React Native. Its theme and palette files are plain.
 */
import {createThemes} from '@bsky.app/alf/dist/themes.js'
import {DEFAULT_PALETTE, DEFAULT_SUBDUED_PALETTE} from '@bsky.app/alf/dist/palette.js'

const DEFAULT_THEMES = createThemes({
  defaultPalette: DEFAULT_PALETTE,
  subduedPalette: DEFAULT_SUBDUED_PALETTE,
})

export const themes = {
  lightPalette: DEFAULT_THEMES.light.palette,
  darkPalette: DEFAULT_THEMES.dark.palette,
  dimPalette: DEFAULT_THEMES.dim.palette,
  light: DEFAULT_THEMES.light,
  dark: DEFAULT_THEMES.dark,
  dim: DEFAULT_THEMES.dim,
}
export const lightPalette = DEFAULT_THEMES.light.palette
export const darkPalette = DEFAULT_THEMES.dark.palette
export const dimPalette = DEFAULT_THEMES.dim.palette
