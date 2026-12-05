import {unwrap} from 'solid-js/store'

import type {Appearance} from '#/horizon/appearance/model'
import {phone} from '../lib/phone'
import {setSettings, settings} from './settings'

/*
 * Theme, backdrop and text, kept apart for the phone layout and wider
 * screens: each follows the account to its other devices on its own
 * (settings.appearance and settings.phoneAppearance). Until something is
 * changed in the phone layout, it shows the same as wider screens; the first
 * change there starts its own copy from them.
 */
export function appearance(): Appearance {
  return (phone() && settings.phoneAppearance) || settings.appearance
}

/** Change one part of the appearance of the layout in use. */
export function setAppearance<K extends keyof Appearance>(k: K, v: Appearance[K]) {
  if (!phone()) return void setSettings('appearance', k as never, v as never)
  if (!settings.phoneAppearance) {
    const start = structuredClone(unwrap(settings.appearance)) as Appearance
    return void setSettings('phoneAppearance', {...start, [k]: v})
  }
  setSettings('phoneAppearance', k as never, v as never)
}
