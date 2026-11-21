import {createMemo, createRoot, createSignal} from 'solid-js'

import {settings} from './settings'

export type ThemeName = 'light' | 'dim' | 'dark'

/*
 * The page theme, from the app's settings' colour mode and dark theme, as
 * the shared code resolves them: System follows the device; dark uses the chosen
 * dark theme (Dim or Dark).
 */
export function resolveTheme(mode: string | undefined, darkTheme: 'dim' | 'dark' | undefined, prefersDark: boolean): ThemeName {
  const m = mode ?? 'system'
  const dark = m === 'dark' || (m === 'system' && prefersDark)
  return dark ? (darkTheme ?? 'dark') : 'light'
}

export const theme = createRoot(() => {
  const query = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : undefined
  const [prefersDark, setPrefersDark] = createSignal(!!query?.matches)
  query?.addEventListener?.('change', (e) => setPrefersDark(e.matches))
  return createMemo<ThemeName>(() => resolveTheme(settings.appearance.colorMode, settings.appearance.darkTheme, prefersDark()))
})
