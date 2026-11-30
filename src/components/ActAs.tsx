import {createEffect, createSignal, createUniqueId, For, onCleanup, Show} from 'solid-js'
import {accountLabel} from '../state/handles'

import {ActAsRefusedError, type ActAsKind, getActAs, holdActAsClients, loadActAsPost, loadActAsProfile, toggleActAs} from '#/horizon/posting-as/act-as'
import {queueHandleLookups, rowsFor} from '#/horizon/system-accounts/hooks'

import {knownAccounts} from '../auth'
import {actAsOpener, actAsRequest, closeActAs} from '../state/act-as-request'
import {useApp} from '../state/api-context'
import {showError} from '../state/interactions'
import {bumpSystemAccounts, systemAccountsVersion} from '../state/system-accounts-store'
import {Dialog} from './Dialog'
import {HeartIcon, PersonIcon, RepostIcon} from './Icons'

/*
 * Act as (Phase 5 design 8.6; system accounts design 8.1,
 * SA-20): "Like as…", "Repost as…" or "Follow @x as…", listing this
 * account's system accounts. Each row is that account's own state (liked,
 * reposted, following), read as it; a press toggles it as that account, at
 * once in the row, and the list stays open so several can act. This
 * account's own likes, reposts and follows don't change.
 *
 * Opening reads nothing: a row's state is read when it gets focus or is
 * pressed, and its client is held from then until the list closes. A row
 * is enabled while unread; a press waits for its one read. An account that
 * needs a sign-in here closes the list and opens its sign-in.
 */

const name = (handle: string | undefined, did: string) => accountLabel(did, handle)
const switcher = () => knownAccounts().map((a) => ({did: a.did, handle: a.handle ?? a.did, service: a.pdsUrl ?? '', isOauthSession: true}))

export default function ActAsHost(props: {onSignIn: (account: {did: string; handle?: string}) => void}) {
  const {bridge} = useApp()
  const req = actAsRequest
  const subject = () => {
    const r = req()!
    return r.kind === 'follow' ? r.profile.did : r.post.uri
  }
  const accounts = () => (systemAccountsVersion(), rowsFor(bridge.clients.did, switcher()).filter((row) => row.state !== 'adding' && row.did !== subject()))
  /* Handles the cache doesn't have, looked up one at a time (never through this account). */
  createEffect(() => {
    const missing = accounts()
      .filter((a) => !a.handle)
      .map((a) => a.did)
    if (missing.length) queueHandleLookups(missing)
  })
  const title = () => {
    const r = req()!
    if (r.kind === 'follow') return `Follow ${name(r.profile.handle, r.profile.did)} as…`
    return r.kind === 'like' ? 'Like as…' : 'Repost as…'
  }

  /* Clients held from a row's first read until the list closes; each row read once. */
  const held = new Map<string, () => void>()
  const reads = new Map<string, Promise<void>>()
  onCleanup(() => held.forEach((release) => release()))
  const prepare = (did: string) => {
    const running = reads.get(did)
    if (running) return running
    if (!held.has(did)) held.set(did, holdActAsClients([did]))
    const r = req()!
    const read = (r.kind === 'follow' ? loadActAsProfile(did, r.profile.did) : loadActAsPost(did, r.post)).finally(bumpSystemAccounts)
    bumpSystemAccounts()
    reads.set(did, read)
    return read
  }

  const signInNote = createUniqueId()
  const close = () => {
    const back = actAsOpener()
    closeActAs()
    queueMicrotask(() => back?.focus())
  }

  return (
    <Dialog open onClose={close} title={title()} description="Only the account you choose acts. This account’s likes, reposts and follows don’t change." closeX>
      <span id={signInNote} class="sr">
        Opens your server’s sign-in
      </span>
      <ul class="actas-list" aria-label="Choose an account to act as">
        <For each={accounts()}>
          {(account) => (
            <li>
              <Show
                when={account.state === 'ready'}
                fallback={
                  <button
                    type="button"
                    class="actas-row"
                    aria-label={account.state === 'signInAgain' ? `Sign in again as ${name(account.handle, account.did)}` : `Sign in as ${name(account.handle, account.did)} on this device`}
                    aria-describedby={signInNote}
                    onClick={() => {
                      props.onSignIn({did: account.did, handle: account.handle})
                      closeActAs()
                    }}
                  >
                    <span class="actas-name">{name(account.handle, account.did)}</span>
                    <span class="muted">{account.state === 'signInAgain' ? 'Sign in again' : 'Sign in on this device'}</span>
                  </button>
                }
              >
                <AccountRow did={account.did} handle={account.handle} kind={req()!.kind} subject={subject()} prepare={prepare} />
              </Show>
            </li>
          )}
        </For>
      </ul>
      <div class="dialog-actions">
        <button type="button" class="btn primary" onClick={close}>
          Done
        </button>
      </div>
    </Dialog>
  )
}

function AccountRow(props: {did: string; handle?: string; kind: ActAsKind; subject: string; prepare: (did: string) => Promise<void>}) {
  const req = actAsRequest
  const handle = () => name(props.handle, props.did)
  const entry = () => (systemAccountsVersion(), getActAs(props.did, props.subject))
  const ready = () => entry()?.status === 'ready'
  const on = () => {
    const e = entry()
    if (e?.status !== 'ready') return false
    return props.kind === 'like' ? !!e.like : props.kind === 'repost' ? !!e.repost : !!e.following
  }
  const [waiting, setWaiting] = createSignal(false)
  /* Unread or reading: enabled, so focus or a press can start the read. */
  const loading = () => !entry() || entry()!.status === 'loading'
  /* One name whatever its state; aria-pressed says whether it's done. */
  const label = () => {
    if (props.kind === 'like') return `Like as ${handle()}`
    if (props.kind === 'repost') return `Repost as ${handle()}`
    return `Follow as ${handle()}`
  }
  /* Read and refused or failed: it says so, keeping focus (a disabled button would drop it). */
  const unusable = () => !loading() && !ready()
  const state = () => {
    const e = entry()
    if (!e || e.status === 'loading') return undefined
    if (e.status === 'error') return 'Couldn’t load'
    if (e.status === 'refused') return e.reason === 'blocked' ? 'Blocked' : 'Can’t see this post'
    if (props.kind === 'like') return on() ? 'Liked' : 'Like'
    if (props.kind === 'repost') return on() ? 'Reposted' : 'Repost'
    return on() ? 'Following' : 'Follow'
  }
  const act = () => {
    const r = req()
    if (!r) return
    const target = r.kind === 'follow' ? r.profile.did : r.post
    const write = toggleActAs(props.did, props.kind, target)
    /* The row turns at once (the store changes before the write lands), and settles when it does. */
    bumpSystemAccounts()
    write
      .catch((e: unknown) => {
        if (e instanceof ActAsRefusedError) showError(e.message)
        else showError(`That didn’t go through as ${handle()}. Try again.`)
      })
      .finally(bumpSystemAccounts)
  }
  const stateId = createUniqueId()
  const press = async () => {
    if (unusable()) return
    if (ready()) return act()
    /* A press waits for this row's one read, then acts. */
    setWaiting(true)
    try {
      await props.prepare(props.did)
    } finally {
      setWaiting(false)
    }
    if (getActAs(props.did, props.subject)?.status === 'ready') act()
  }
  const Icon = () => (props.kind === 'like' ? <HeartIcon /> : props.kind === 'repost' ? <RepostIcon /> : <PersonIcon />)
  return (
    <button
      type="button"
      class="actas-row"
      classList={{on: on(), [props.kind]: true}}
      aria-label={label()}
      aria-pressed={ready() ? on() : undefined}
      aria-disabled={unusable()}
      aria-describedby={unusable() ? stateId : undefined}
      onFocus={() => void props.prepare(props.did)}
      onClick={() => void press()}
    >
      <span class="actas-name">{handle()}</span>
      <Show
        when={!(waiting() || entry()?.status === 'loading')}
        fallback={
          <span class="actas-state">
            <span class="spinner" aria-hidden="true" />
            <span class="sr">Checking {handle()}…</span>
          </span>
        }
      >
        <Show when={state()}>
          {(s) => (
            <span class="actas-state">
              <Show when={ready()}>
                <span class="actas-icon" aria-hidden="true">
                  <Icon />
                </span>
              </Show>
              <span class="muted" id={stateId}>
                {s()}
              </span>
            </span>
          )}
        </Show>
      </Show>
    </button>
  )
}
