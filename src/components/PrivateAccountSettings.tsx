import {A} from '@solidjs/router'
import {accountLabel} from '../state/handles'
import {createEffect, createResource, createSignal, For, on, onCleanup, onMount, Show} from 'solid-js'

import {type PrivateRule} from '#/horizon/umbrae/private-account'
import {hasUmbraePrivateScopes} from '#/horizon/umbrae/scopes'

import {requestUmbraePermissions} from '../auth'
import {app} from '../lexicons'
import {useApp} from '../state/api-context'

import {umbraeAvailable} from '../horizon/umbrae'
import {focusAfter} from '../lib/focus'
import {profilePath} from '../lib/paths'
import {showMessage} from '../state/interactions'
import {
  approve,
  approvedFollowers,
  refreshApprovedFollowers,
  removeFollower,
  followRequests,
  moveProgress,
  moving,
  privateErrorText,
  privateStatus,
  readRules,
  refreshFollowRequests,
  refreshPrivateStatus,
  movesLeft,
  MISSING_PERMISSION,
  saveRules,
  startPrivate,
  startPublic,
  stopMoving,
} from '../state/private-account'
import {addToFollowersGroup, myFollowers} from '../state/umbrae-social'
import {Dialog} from './Dialog'
import {Group} from './settings'

/*
 * Settings › Privacy and security › Private account (Umbrae v0.8.1): the one
 * switch, who the account is shown to, the move's progress (with Stop, and
 * Continue when it stopped part way), going public again, and the follow
 * requests to approve.
 */

const RULES: Array<{kind: 'approvedFollowers' | 'following' | 'mutuals'; label: string; detail: string}> = [
  {kind: 'approvedFollowers', label: 'Approved followers', detail: 'People who asked to follow you and you approved.'},
  {kind: 'following', label: 'People you follow', detail: 'Everyone you follow publicly.'},
  {kind: 'mutuals', label: 'Mutuals', detail: 'People you follow who follow you back.'},
]

const WHAT: Record<string, string> = {
  'app.bsky.feed.post': 'posts',
  'app.bsky.feed.repost': 'reposts',
  'app.bsky.feed.like': 'likes',
  'app.bsky.feed.threadgate': 'reply settings',
  'app.bsky.feed.postgate': 'quote settings',
}
const whatOf = (collection: string) => WHAT[collection] ?? 'records'

export function PrivateAccountSettings() {
  const [rules, setRules] = createSignal<PrivateRule[]>([{kind: 'approvedFollowers'}])
  const [rulesDirty, setRulesDirty] = createSignal(false)
  const [confirm, setConfirm] = createSignal<'private' | 'public'>()
  const [error, setError] = createSignal<string>()
  const [busy, setBusy] = createSignal(false)
  const {bridge} = useApp()
  /*
   * Moving needs the Private account permission, which a sign-in made before
   * it was asked for lacks: then nothing starts, and Sign in again gives it.
   * Unknown (the server didn't say) lets it try.
   */
  const permitted = () => {
    const g = bridge.grantedScope
    return g === undefined || hasUmbraePrivateScopes(g)
  }
  const signInAgain = () =>
    void requestUmbraePermissions(bridge.clients.did).catch((e) => setError(e instanceof Error ? e.message : String(e)))

  onMount(() => {
    void refreshPrivateStatus().catch((e) => setError(privateErrorText(e)))
    void readRules().then(
      (r) => r.length && setRules(r),
      () => {},
    )
  })

  const state = () => privateStatus()?.state
  /* A move that stopped part way: which way, and how many are left. */
  const pendingWay = () => {
    const s = privateStatus()
    return s?.state === 'moving' ? s.direction : undefined
  }
  const [left, setLeft] = createSignal<{left: number; more: boolean}>()
  createEffect(
    on([pendingWay, moving] as const, ([way, running]) => {
      setLeft(undefined)
      if (way && !running) void movesLeft(way).then(setLeft, () => {})
    }),
  )
  const isPrivate = () => state() === 'private' || (state() === 'moving' && pendingWay() === 'private')
  const ruleOn = (kind: string) => rules().some((r) => r.kind === kind)
  const toggleRule = (kind: 'approvedFollowers' | 'following' | 'mutuals', on: boolean) => {
    setRules((all) => (on ? [...all.filter((r) => r.kind !== kind), {kind}] : all.filter((r) => r.kind !== kind)))
    setRulesDirty(true)
  }

  createRequestsLoader(isPrivate)

  const go = async (direction: 'private' | 'public') => {
    setConfirm(undefined)
    setError(undefined)
    focusAfter('#private-progress')
    try {
      const r = direction === 'private' ? await startPrivate(rules()) : await startPublic()
      if (moving() === undefined && privateStatus()?.state !== 'moving') {
        showMessage(direction === 'private' ? 'Your account is private' : 'Your account is public')
      }
      if (r.refused.length) setError(`${r.refused.length} ${r.refused.length === 1 ? 'record' : 'records'} couldn’t be moved and stayed where they were.`)
    } catch (e) {
      setError(privateErrorText(e))
    }
  }

  const save = async () => {
    setBusy(true)
    setError(undefined)
    try {
      await saveRules(rules())
      setRulesDirty(false)
      showMessage('Saved who sees your account')
    } catch (e) {
      setError(privateErrorText(e))
    } finally {
      setBusy(false)
    }
  }

  const progressText = () => {
    const p = moveProgress()
    if (!p) return ''
    const way = p.direction === 'private' ? 'inside' : 'back out'
    if (p.native) return `Your server is moving everything ${way} at once.`
    return `${p.moved.toLocaleString()} moved ${way}${p.collection ? `, now ${whatOf(p.collection)}` : ''}.`
  }

  const rulesPicker = (
    <fieldset class="setting-choice">
      <legend>Who sees your posts</legend>
      <For each={RULES}>
        {(r) => (
          <label class="ep-check">
            <input type="checkbox" checked={ruleOn(r.kind)} onChange={(e) => toggleRule(r.kind, e.currentTarget.checked)} />
            <span>
              {r.label}
              <span class="muted setting-desc"> {r.detail}</span>
            </span>
          </label>
        )}
      </For>
      <Show when={!rules().length}>
        <p class="muted setting-desc">With none chosen, only you see your posts.</p>
      </Show>
    </fieldset>
  )

  return (
    <Show when={umbraeAvailable()}>
      <Group
        title="Private account"
        description="Your posts, reposts and likes move off the public network, and only the people you choose see them. Signed-out viewers stop seeing you at once. Your follows, blocks and lists stay public."
      >
        <Show when={privateStatus()} fallback={<p class="muted">{error() ? '' : 'Loading…'}</p>}>
          <p>
            <b>{isPrivate() ? 'Your account is private.' : 'Your account is public.'}</b>
            <Show when={pendingWay() && !moving()}>
              {' '}
              {left()?.left === 0 && !left()!.more
                ? `It still needs to finish setting up${pendingWay() === 'private' ? '' : ' going public'}.`
                : left() ? `${left()!.left.toLocaleString()}${left()!.more ? '+' : ''} ${left()!.left === 1 ? 'record' : 'records'} still to move ${pendingWay() === 'private' ? 'inside' : 'back out'}.` : `Some records haven’t moved ${pendingWay() === 'private' ? 'inside' : 'back out'} yet.`}
            </Show>
          </p>
          {rulesPicker}
          <Show when={isPrivate() && rulesDirty()}>
            <button type="button" class="btn" aria-busy={busy()} onClick={() => !busy() && void save()}>
              Save who sees it
            </button>
          </Show>

          <div id="private-progress" tabindex="-1" class="private-progress" role="status" aria-live="polite">
            <Show when={moving()}>
              <p>{progressText() || 'Starting…'}</p>
            </Show>
          </div>

          <Show when={!permitted() && !moving()}>
            <div class="notice" role="note">
              <span>{MISSING_PERMISSION}</span>
              <button type="button" class="btn primary" onClick={signInAgain}>
                Sign in again
              </button>
            </div>
          </Show>
          <div class="dialog-actions">
            <Show when={moving()}>
              <button type="button" class="btn" onClick={stopMoving}>
                Stop for now
              </button>
            </Show>
            <Show when={!moving() && permitted() && state() === 'public'}>
              <button type="button" class="btn primary" onClick={() => setConfirm('private')}>
                Make my account private
              </button>
            </Show>
            <Show when={!moving() && permitted() && pendingWay()}>
              <button type="button" class="btn primary" onClick={() => void go(pendingWay()!)}>
                Continue moving
              </button>
            </Show>
            <Show when={!moving() && permitted() && isPrivate() && pendingWay() !== 'public'}>
              <button type="button" class="btn" onClick={() => setConfirm('public')}>
                Make my account public
              </button>
            </Show>
          </div>
        </Show>
        <Show when={error()}>
          <p class="ep-error" role="alert">
            {error()}
          </p>
        </Show>
      </Group>

      <Show when={isPrivate()}>
        <Group title="Follow requests" description="People asking to see your Private account. Approving makes them approved followers.">
          <Show when={followRequests()} fallback={<p class="muted">Loading…</p>}>
            {(list) => (
              <Show when={list().length} fallback={<p class="muted">No requests right now.</p>}>
                <ul class="people" aria-label="Follow requests">
                  <For each={list()}>
                    {(r) => (
                      <li class="person">
                        <A href={profilePath(r.handle ?? r.did)} class="person-link">
                          <span class="person-names">
                            <b>{accountLabel(r.did, r.handle)}</b>
                          </span>
                        </A>
                        <button type="button" class="btn primary" onClick={() => void approve([r.did]).then(() => showMessage('Approved'), (e) => setError(privateErrorText(e)))}>
                          Approve<span class="sr"> {accountLabel(r.did, r.handle)}</span>
                        </button>
                      </li>
                    )}
                  </For>
                </ul>
                <Show when={list().length > 1}>
                  <button type="button" class="btn" onClick={() => void approve(list().map((r) => r.did)).then(() => showMessage('Approved everyone'), (e) => setError(privateErrorText(e)))}>
                    Approve all
                  </button>
                </Show>
              </Show>
            )}
          </Show>
        </Group>
      </Show>

      <Show when={isPrivate()}>
        <ApprovedFollowersList onError={setError} />
      </Show>

      <Dialog
        open={confirm() === 'private'}
        onClose={() => setConfirm(undefined)}
        title="Make your account private?"
        description="Signed-out viewers stop seeing you at once. Then your posts, reposts and likes move inside, a batch at a time, which can take a while on a large account; you can stop and continue. Only the people you chose see them. Your follows, blocks and lists stay public."
      >
        <div class="dialog-actions">
          <button type="button" class="btn" onClick={() => setConfirm(undefined)}>
            Cancel
          </button>
          <button type="button" class="btn primary" onClick={() => void go('private')}>
            Make it private
          </button>
        </div>
      </Dialog>
      <Dialog
        open={confirm() === 'public'}
        onClose={() => setConfirm(undefined)}
        title="Make your account public?"
        description="Your posts, reposts and likes move back to the public network, except any that are tied to something that stays private. Everyone, signed out too, can see them again."
      >
        <div class="dialog-actions">
          <button type="button" class="btn" onClick={() => setConfirm(undefined)}>
            Cancel
          </button>
          <button type="button" class="btn primary" onClick={() => void go('public')}>
            Make it public
          </button>
        </div>
      </Dialog>
    </Show>
  )
}

/* Requests are read once the account is private, and again every minute while this page is open. */
function createRequestsLoader(isPrivate: () => boolean) {
  createEffect(
    on(isPrivate, (on) => {
      if (!on) return
      const read = () => void refreshFollowRequests().catch(() => {})
      read()
      const id = setInterval(read, 60_000)
      onCleanup(() => clearInterval(id))
    }),
  )
}

/* Your approved followers (Umbrae v0.9.1): each with Remove, which asks first. */
function ApprovedFollowersList(props: {onError: (e: string) => void}) {
  const [removing, setRemoving] = createSignal<{did: string; name: string}>()
  const {bridge: b} = useApp()
  onMount(() => void refreshApprovedFollowers().catch(() => {}))
  /*
   * Approvals and the Umbrae Followers group are kept in step (approving adds
   * to it, removing takes out). Anyone approved before that, or while it
   * failed, is added here once both lists are read: quietly, once a visit.
   */
  let caughtUp = false
  createEffect(() => {
    const approved = approvedFollowers()
    const group = myFollowers()
    if (caughtUp || !approved || !group || !umbraeAvailable()) return
    caughtUp = true
    const missing = approved.map((f) => f.did).filter((d) => !group.includes(d))
    if (missing.length) void addToFollowersGroup(missing).catch(() => (caughtUp = false))
  })
  /* Names and handles, read in batches of 25. */
  const [people] = createResource(
    () => approvedFollowers()?.map((f) => f.did).join(' '),
    async (key) => {
      const dids = key.split(' ').filter(Boolean)
      const out = new Map<string, {handle: string; displayName?: string}>()
      for (let i = 0; i < dids.length; i += 25) {
        try {
          const r = (await b.clients.appviewClient.call(app.bsky.actor.getProfiles, {actors: dids.slice(i, i + 25) as never})) as unknown as {profiles: Array<{did: string; handle: string; displayName?: string}>}
          for (const p of r.profiles) out.set(p.did, p)
        } catch {
          /* Shown by DID. */
        }
      }
      return out
    },
  )
  const nameOf = (did: string) => {
    const p = people()?.get(did)
    return p ? p.displayName?.trim() || `@${p.handle}` : accountLabel(did)
  }
  return (
    <Group title="Approved followers" description="People who see your Private account because you approved them.">
      <Show when={approvedFollowers()} fallback={<p class="muted">Loading…</p>}>
        {(list) => (
          <Show when={list().length} fallback={<p class="muted">No approved followers yet.</p>}>
            <ul class="people" aria-label="Approved followers">
              <For each={list()}>
                {(f) => (
                  <li class="person">
                    <A href={profilePath(people()?.get(f.did)?.handle ?? f.did)} class="person-link">
                      <span class="person-names">
                        <b>{nameOf(f.did)}</b>
                        <Show when={people()?.get(f.did)?.handle}>{(h) => <span class="handle">@{h()}</span>}</Show>
                      </span>
                    </A>
                    <button type="button" class="btn danger" onClick={() => setRemoving({did: f.did, name: nameOf(f.did)})}>
                      Remove<span class="sr"> {nameOf(f.did)}</span>
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        )}
      </Show>
      <Dialog
        open={!!removing()}
        onClose={() => setRemoving(undefined)}
        title={`Remove ${removing()?.name ?? 'this follower'}?`}
        description="They stop seeing your Private account. They can ask again."
      >
        <div class="dialog-actions">
          <button type="button" class="btn" onClick={() => setRemoving(undefined)}>
            Cancel
          </button>
          <button
            type="button"
            class="btn danger"
            onClick={() => {
              const r = removing()
              setRemoving(undefined)
              if (r) void removeFollower(r.did).then(() => showMessage('Removed'), (e) => props.onError(privateErrorText(e)))
            }}
          >
            Remove
          </button>
        </div>
      </Dialog>
    </Group>
  )
}
