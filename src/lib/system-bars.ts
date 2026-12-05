import {createEffect, createRoot} from 'solid-js'

import {theme} from '../state/theme'

/*
 * Where the page runs edge to edge under the phone's own bars (its status
 * bar's clock and icons), those icons follow Zenith's theme rather than the
 * phone's: dark on a light theme, light on dim and dark. The strip behind
 * them is the page's surface (phone.css), never the backdrop, so they stay
 * readable over any flag or picture.
 *
 * Only where the page's host offers it (window.Capacitor's SystemBars);
 * nothing anywhere else.
 */
type SystemBars = {setStyle(o: {style: 'DARK' | 'LIGHT'; bar?: 'StatusBar' | 'NavigationBar'}): Promise<void>}

function systemBars(): SystemBars | undefined {
  const cap = (window as {Capacitor?: {Plugins?: {SystemBars?: SystemBars}}}).Capacitor
  return cap?.Plugins?.SystemBars
}

let started = false
export function followThemeInSystemBars() {
  if (started) return
  const bars = systemBars()
  if (!bars) return
  started = true
  createRoot(() =>
    createEffect(() => {
      /* DARK: light icons, for a dark page. */
      const style = theme() === 'light' ? 'LIGHT' : 'DARK'
      void bars.setStyle({style}).catch(() => {})
    }),
  )
}
