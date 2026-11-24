import {createSignal, lazy, Show} from 'solid-js'

import {actAsOpener, actAsRequest} from '../state/act-as-request'
import {useApp} from '../state/api-context'

/*
 * Where Act as lives in the shell: its list, and the sign-in an account in
 * it can need (as in the Plurality section). Both load when first used.
 */
const ActAsHost = lazy(() => import('./ActAs'))
const SignIn = lazy(() => import('./SystemAccounts').then((m) => ({default: m.AddDialog})))

export function ActAsRoot() {
  const {bridge} = useApp()
  const [signIn, setSignIn] = createSignal<{did: string; handle?: string}>()
  return (
    <>
      <Show when={actAsRequest()}>
        <ActAsHost onSignIn={setSignIn} />
      </Show>
      <Show when={signIn()} keyed>
        {(account) => (
          <SignIn
            registrar={bridge.clients.did}
            reverify={account}
            onClose={() => {
              setSignIn(undefined)
              queueMicrotask(() => actAsOpener()?.focus())
            }}
            onDone={() => {}}
          />
        )}
      </Show>
    </>
  )
}
