import {createContext, useContext} from 'solid-js'

import type {Api} from '../api'
import type {OAuthSession} from '../auth'
import type {Bridge} from '../horizon/bridge'

/** `session`: none when signed out (see state/guest). */
export type AppContext = {api: Api; session?: OAuthSession; bridge: Bridge; signOut: () => Promise<void>}

export const ApiContext = createContext<AppContext>()

export function useApp() {
  const ctx = useContext(ApiContext)
  if (!ctx) throw new Error('useApp outside ApiContext')
  return ctx
}
