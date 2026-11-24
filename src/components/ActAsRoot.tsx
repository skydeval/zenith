import {lazy, Show} from 'solid-js'

import {actAsOpener, actAsRequest, endSystemAccountSignIn, requestSystemAccountSignIn, systemAccountSignIn} from '../state/act-as-request'
import {useApp} from '../state/api-context'

/*
 * Where Act as lives in the shell: its list, and the sign-in a system
 * account can need (asked for by Act as or the composer's Posting as, as in
 * the Plurality section). Both load when first used.
 */
const ActAsHost = lazy(() => import('./ActAs'))
const SignIn = lazy(() => import('./SystemAccounts').then((m) => ({default: m.AddDialog})))

export function ActAsRoot() {
  const {bridge} = useApp()
  return (
    <>
      <Show when={actAsRequest()}>
        <ActAsHost onSignIn={requestSystemAccountSignIn} />
      </Show>
      <Show when={systemAccountSignIn()} keyed>
        {(account) => (
          <SignIn
            registrar={bridge.clients.did}
            reverify={account}
            onClose={() => {
              endSystemAccountSignIn()
              queueMicrotask(() => actAsOpener()?.focus())
            }}
            onDone={() => {}}
          />
        )}
      </Show>
    </>
  )
}
