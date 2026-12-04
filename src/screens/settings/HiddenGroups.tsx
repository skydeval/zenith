import {createEffect, createResource, createSignal, For, on, Show, untrack} from 'solid-js'

import {addMembers, createGroup, deleteGroup, type GroupSummary, listMembers, removeMembers, renameGroup} from '#/horizon/umbrae/groups'
import {accountHasSpacesKey, pdsSupportsUmbrae} from '#/horizon/umbrae/support'
import {UMBRAE_BUILD} from '#/horizon/umbrae/switch'

import {requestUmbraePermissions} from '../../auth'
import {Dialog} from '../../components/Dialog'
import {Group, SettingsPage} from '../../components/settings'
import {delegatorFor, umbraeAccountsNow, umbraeAvailable, umbraeGrantedNow, umbraePrism} from '../../horizon/umbrae'
import {focusAfter, neighbourOf} from '../../lib/focus'
import {useApp} from '../../state/api-context'
import {ownGroups, refreshOwnGroups} from '../../state/umbrae-groups'
import {answerRequest, incomingRequests, myFollowers, updateFollowers} from '../../state/umbrae-social'
import {app} from '../../lexicons'
import {Avatar} from '../../components/Avatar'
import {displayName} from '../../lib/paths'
import type {ProfileBasic} from '../../types'
import {ListEditor} from './Audiences'
import {UmbraeSettings as UmbraeNotifications} from './Notifications'

/*
 * Hidden posts (Umbrae): turning them on for this sign-in, and your groups,
 * as the shared HiddenGroupsScreen and GroupEditorDialog. Every write is
 * the shared (createGroup, renameGroup, addMembers, removeMembers,
 * deleteGroup); a new group is handed to prism at once, so its posts show.
 *
 * Only me and Followers are always there and aren't edited here: Only me is
 * just you, and Followers is your approved followers.
 */
const MAX_GROUP_MEMBERS = 5000

export function HiddenGroupsSettings() {
  const {bridge} = useApp()
  const c = bridge.clients
  const groups = () => ownGroups()
  const [editing, setEditing] = createSignal<GroupSummary | 'new' | 'followers'>()
  const [deleting, setDeleting] = createSignal<GroupSummary>()
  const [deleteError, setDeleteError] = createSignal<string>()
  const [consentError, setConsentError] = createSignal<string>()
  const [asking, setAsking] = createSignal(false)
  let deleteRow: Element | null = null
  /* Whether the account's server supports spaces at all: without it there's nothing to ask for. */
  const [serverSupports] = createResource(
    () => (umbraeGrantedNow() === false && c.pdsUrl ? c.pdsUrl : undefined),
    (pds) => pdsSupportsUmbrae(pds),
  )
  /* This account's spaces key, published in its identity: without it others can't read its groups. */
  /* Plain signals, not a resource: reading one while it reloads would blank the column. */
  const [keyed, setKeyed] = createSignal<boolean>()
  const [checkingKey, setCheckingKey] = createSignal(false)
  const checkKey = async () => {
    setCheckingKey(true)
    setKeyed(await accountHasSpacesKey(c.did))
    setCheckingKey(false)
  }
  void checkKey()
  const keyMissing = () => keyed() === false
  /* The server's answer only once it's in (read while loading, it would blank the column). */
  const supports = () => (serverSupports.state === 'ready' ? serverSupports() : undefined)
  const serverReady = () => (supports() !== undefined && keyed() !== undefined ? supports() && !keyMissing() : undefined)

  /* The editor opens in place, its name field focused; closing hands focus back to the button that opened it. */
  const open = (target: GroupSummary | 'new' | 'followers') => {
    setEditing(target)
    focusAfter(target === 'followers' ? '#audience-search' : '#audience-name')
  }
  const close = (back: string) => {
    setEditing(undefined)
    focusAfter(back)
  }

  const ask = () => {
    if (asking()) return
    setAsking(true)
    setConsentError(undefined)
    requestUmbraePermissions(c.did).catch((e) => {
      setAsking(false)
      setConsentError(e instanceof Error ? e.message : String(e))
    })
  }

  const remove = async (g: GroupSummary) => {
    setDeleteError(undefined)
    try {
      await deleteGroup(c.pdsClient, g.space)
      focusAfter([neighbourOf(deleteRow, 'button.danger'), '#new-hidden-group', 'section.settings h1'])
      setDeleting(undefined)
      void refreshOwnGroups()
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : String(e))
    }
  }

  const name = (g: GroupSummary) => g.name || 'Untitled group'
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  const followersNote = () => {
    const asks = incomingRequests()?.length ?? 0
    if (asks) return plural(asks, 'request', 'requests')
    const n = myFollowers()?.length
    return n === undefined ? 'Your approved followers' : plural(n, 'approved follower', 'approved followers')
  }

  return (
    <SettingsPage title="Umbrae" back={{href: '/settings/zenith-social', label: 'Zenith Social'}}>
      <Show when={UMBRAE_BUILD} fallback={<p class="setting-tip">Umbrae isn’t in this build.</p>}>
        <Show when={umbraePrism()} fallback={<p class="setting-tip">Umbrae isn’t available on your account right now.</p>}>
          {/* A sign-in without Umbrae's permissions: ask for them, nothing forced. */}
          {/* A server with spaces that hasn't published this account's key: the setup page adds it. */}
          <Show when={keyMissing() && (umbraeGrantedNow() !== false || supports() === true)}>
            <SpacesSetup did={c.did} onCheck={() => void checkKey()} checking={checkingKey()} />
          </Show>
          <Show when={umbraeGrantedNow() === false && supports() === false}>
            <div class="settings-group">
              <p class="setting-desc">
                Your account’s server doesn’t support Umbrae yet, so for now you can read the Umbrae posts of groups you’re in, but not post or make groups. Bluesky’s servers get support when it reaches them; nothing needs doing until then.
              </p>
            </div>
          </Show>
          <Show when={umbraeGrantedNow() === false && serverReady() === true}>
            <div class="settings-group">
              <p class="setting-desc">
                Umbrae posts are seen only by the people in a group you choose. To use Umbrae, Zenith Social needs your server’s permission to read and write your groups.
              </p>
              <button type="button" class="btn primary" aria-busy={asking()} onClick={ask}>
                {asking() ? 'Opening your server…' : 'Turn on Umbrae'}
              </button>
              <Show when={consentError()}>
                <p class="setting-error-inline" role="alert">
                  {consentError()}
                </p>
              </Show>
            </div>
          </Show>
          <Show when={umbraeGrantedNow() === undefined || (umbraeGrantedNow() === false && supports() !== false && serverReady() === undefined && !keyMissing())}>
            <p class="muted pad">Checking…</p>
          </Show>
          <Show when={umbraeAvailable()}>
            {/* Granted before v0.4.2's permissions: followers-only features need them. */}
            <Show when={umbraeAccountsNow() === false}>
              <div class="settings-group">
                <p class="setting-desc">Followers-only posts need one more permission from your server.</p>
                <button type="button" class="btn" aria-busy={asking()} onClick={ask}>
                  Allow followers-only posts
                </button>
                <Show when={consentError()}>
                  <p class="setting-error-inline" role="alert">
                    {consentError()}
                  </p>
                </Show>
              </div>
            </Show>
            <div class="settings-group">
              <p class="muted setting-desc">
                An Umbrae post is seen only by the people in its group. Only me and Followers are always here; make a group to share with just the people you add.
              </p>
              <button
                id="new-hidden-group"
                type="button"
                class="btn primary"
                aria-expanded={editing() === 'new'}
                aria-controls="new-hidden-group-editor"
                onClick={() => open('new')}
              >
                New group
              </button>
              {/* Opens here in the column, not over it. */}
              <Show when={editing() === 'new'}>
                <div id="new-hidden-group-editor" class="inline-editor" role="group" aria-labelledby="new-hidden-group-title">
                  <h3 id="new-hidden-group-title">New group</h3>
                  <GroupEditor target="new" onDone={() => close('#new-hidden-group')} />
                </div>
              </Show>
            </div>
            <Group title="Always here">
              <ul class="account-rows">
                <li class="account-row">
                  <span>
                    <b>Only me</b>
                    <span class="muted account-value">Just you</span>
                  </span>
                </li>
                <Show when={umbraeAccountsNow()}>
                  <li class="account-row" classList={{editing: editing() === 'followers'}}>
                    <span>
                      <b>Followers</b>
                      <span class="muted account-value">{followersNote()}</span>
                    </span>
                    <span class="saved-feed-actions">
                      <button
                        id="edit-hidden-followers"
                        type="button"
                        class="btn"
                        aria-expanded={editing() === 'followers'}
                        onClick={() => (editing() === 'followers' ? close('#edit-hidden-followers') : open('followers'))}
                      >
                        Edit<span class="sr"> your approved followers</span>
                      </button>
                    </span>
                    {/* Approving and removing open here, under the row. */}
                    <Show when={editing() === 'followers'}>
                      <div class="inline-editor" role="group" aria-label="Your approved followers">
                        <FollowersEditor onDone={() => close('#edit-hidden-followers')} />
                      </div>
                    </Show>
                  </li>
                </Show>
              </ul>
            </Group>
            <Show when={umbraeAccountsNow() && incomingRequests()?.length}>
              <Group title="Follow requests" description="Only you see these requests. Someone you decline isn’t told.">
                <FollowRequests />
              </Group>
            </Show>
            <Group title="Your groups">
              <Show when={groups()} fallback={<p class="muted pad">Loading…</p>}>
                <Show when={groups()!.length} fallback={<p class="muted pad">You haven’t made any groups yet.</p>}>
                  <ul class="account-rows">
                    <For each={groups()}>
                      {(g, i) => (
                        <li class="account-row" classList={{editing: editing() === g}}>
                          <span>
                            <b>{name(g)}</b>
                          </span>
                          <span class="saved-feed-actions">
                            <button
                              id={`edit-hidden-group-${i()}`}
                              type="button"
                              class="btn"
                              aria-expanded={editing() === g}
                              onClick={() => (editing() === g ? close(`#edit-hidden-group-${i()}`) : open(g))}
                            >
                              Edit<span class="sr"> {name(g)}</span>
                            </button>
                            <button
                              type="button"
                              class="btn danger"
                              onClick={(e) => {
                                deleteRow = e.currentTarget.closest('li')
                                setDeleteError(undefined)
                                setDeleting(g)
                              }}
                            >
                              Delete<span class="sr"> {name(g)}</span>
                            </button>
                          </span>
                          {/* Editing opens under its row, in the column. */}
                          <Show when={editing() === g}>
                            <div class="inline-editor" role="group" aria-label={`Edit ${name(g)}`}>
                              <GroupEditor target={g} onDone={() => close(`#edit-hidden-group-${i()}`)} />
                            </div>
                          </Show>
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
              </Show>
            </Group>
            <UmbraeNotifications />
          </Show>
        </Show>
      </Show>

      <Dialog
        open={!!deleting()}
        onClose={() => setDeleting(undefined)}
        title={`Delete ${deleting() ? name(deleting()!) : ''}?`}
        description="Its posts stay in their authors’ accounts, but no one will be able to read them any more. This can’t be undone."
      >
        <Show when={deleteError()}>
          <p class="setting-error-inline" role="alert">
            {deleteError()}
          </p>
        </Show>
        <div class="dialog-actions">
          <button type="button" class="btn" onClick={() => setDeleting(undefined)}>
            Cancel
          </button>
          <button type="button" class="btn danger" onClick={() => void remove(deleting()!)}>
            Delete
          </button>
        </div>
      </Dialog>

    </SettingsPage>
  )
}

/* The separate page that adds an account's spaces key; Zenith itself never asks for identity permission. */
const SPACES_SETUP = 'https://spaces-setup.atzenith.social/'

/** An account whose spaces key isn't published yet: a link to the page that adds it, and a way to check again after. */
function SpacesSetup(props: {did: string; onCheck: () => void; checking: boolean}) {
  const href = () => `${SPACES_SETUP}?return=${encodeURIComponent(`${location.origin}/settings/hidden-posts`)}`
  return (
    <div class="settings-group">
      <h2 class="setting-label" id="spaces-setup-title">
        Set up spaces for this account?
      </h2>
      <Show
        when={props.did.startsWith('did:plc:')}
        fallback={
          <p class="setting-desc">
            Your server supports spaces but hasn’t published this account’s spaces key yet. Your account’s identity lives at your own web address, so add your server’s spaces key to your did.json, then check again.
          </p>
        }
      >
        <p class="setting-desc">
          Your server supports spaces but hasn’t published this account’s spaces key yet, so Umbrae can’t work for it. A separate setup page adds the key: you sign in there, confirm with a code your server emails you, and it signs out when it’s done. Zenith Social never holds that permission.
        </p>
      </Show>
      <div class="row-actions">
        <Show when={props.did.startsWith('did:plc:')}>
          <a class="btn primary" href={href()} aria-describedby="spaces-setup-title">
            Set up spaces
          </a>
        </Show>
        <button type="button" class="btn" aria-busy={props.checking} disabled={props.checking} onClick={props.onCheck}>
          {props.checking ? 'Checking…' : 'Check again'}
        </button>
      </div>
    </div>
  )
}

/** A group's name and people: a new group, or one of yours with its members read first. */
function GroupEditor(props: {target: GroupSummary | 'new'; onDone: () => void}) {
  const {bridge} = useApp()
  const c = bridge.clients
  const existing = props.target === 'new' ? undefined : props.target
  /* Its members as its PDS lists them, without you (you're always in your own group). */
  const [before] = createResource(
    () => existing,
    async (g) => (await listMembers(c.pdsClient, g.space)).map((m) => m.did).filter((d) => d !== c.did),
  )
  const save = async (name: string, members: string[]) => {
    if (!name.trim()) throw new Error('Give the group a name.')
    if (!existing) {
      const space = await createGroup(c.pdsClient, c.did, {name, members})
      /* Handed to prism at once, so its posts show. */
      const delegator = delegatorFor(c.pdsClient)
      delegator.needs(space.toString())
      void delegator.run()
    } else {
      const was = before() ?? []
      if (name.trim() !== (existing.name ?? '')) await renameGroup(c.pdsClient, existing.space, {name, description: existing.description})
      const added = members.filter((d) => !was.includes(d))
      const removed = was.filter((d) => !members.includes(d))
      if (added.length) await addMembers(c.pdsClient, existing.space, added)
      if (removed.length) await removeMembers(c.pdsClient, existing.space, removed)
    }
    void refreshOwnGroups()
    props.onDone()
  }
  return (
    <Show when={!existing || before.state === 'ready' || before.error} fallback={<p class="muted">Loading the group…</p>}>
      <Show when={!before.error} fallback={<p class="setting-error-inline" role="alert">Couldn’t read this group’s people.</p>}>
        <ListEditor noun="group" max={MAX_GROUP_MEMBERS} entry={existing ? {name: existing.name ?? '', members: before() ?? []} : undefined} onCancel={props.onDone} onSave={save} />
      </Show>
    </Show>
  )
}

/**
 * Your approved followers: they read and reply to your followers-only
 * posts. Removing someone takes that away, and their replies there go for
 * everyone, so it asks once more first.
 */
function FollowersEditor(props: {onDone: () => void}) {
  const [confirmed, setConfirmed] = createSignal(false)
  const before = () => myFollowers()
  const save = async (_name: string, members: string[]) => {
    const was = before() ?? []
    const removing = was.filter((d) => !members.includes(d)).length
    if (removing && !confirmed()) {
      setConfirmed(true)
      throw new Error(
        `Removing ${removing === 1 ? 'this follower' : `these ${removing} followers`} takes away their access to every followers-only post, and their replies there disappear for everyone. Press Save again to remove them.`,
      )
    }
    await updateFollowers(was, members)
    props.onDone()
  }
  return (
    <Show when={before()} fallback={<p class="muted">Loading your followers…</p>}>
      <p class="muted setting-desc">Your followers-only posts are seen only by the people you approve here.</p>
      <ListEditor noun="followers" max={MAX_GROUP_MEMBERS} entry={{name: '', members: before()!}} onCancel={props.onDone} onSave={save} />
    </Show>
  )
}

/** Requests to see your followers-only posts: Approve makes them a follower at once; Decline only drops the request. */
function FollowRequests() {
  const {bridge} = useApp()
  const [busy, setBusy] = createSignal<string>()
  const [error, setError] = createSignal<string>()
  const [people, setPeople] = createSignal(new Map<string, ProfileBasic>(), {equals: false})
  const dids = () => (incomingRequests() ?? []).map((r) => r.requester)
  /* Their profiles, looked up as they come (plain signals: nothing here suspends the column). */
  createEffect(
    on(dids, (list) => {
      const missing = list.filter((d) => !untrack(people).has(d))
      for (let i = 0; i < missing.length; i += 25) {
        void bridge.clients.appviewClient.call(app.bsky.actor.getProfiles, {actors: missing.slice(i, i + 25) as never}).then(
          (res) => setPeople((m) => ((res as unknown as {profiles: ProfileBasic[]}).profiles.forEach((p) => m.set(p.did, p)), m)),
          () => {},
        )
      }
    }),
  )
  const answer = async (did: string, approved: boolean, row: Element | null) => {
    setBusy(did)
    setError(undefined)
    try {
      await answerRequest(did, approved)
      focusAfter([neighbourOf(row, 'button'), '#edit-hidden-followers'])
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(undefined)
    }
  }
  return (
    <>
      <ul class="member-list" aria-label="Follow requests">
        <For each={dids()}>
          {(did) => {
            const p = () => people().get(did)
            const who = () => (p() ? displayName(p()!) : did)
            return (
              <li class="member">
                <Show when={p()}>{(pp) => <Avatar profile={pp()} size={28} />}</Show>
                <span class="member-name">{p() ? `${displayName(p()!)} @${p()!.handle}` : did}</span>
                <button type="button" class="btn primary" disabled={busy() === did} onClick={(e) => void answer(did, true, e.currentTarget.closest('li'))}>
                  Approve<span class="sr"> {who()} as a follower</span>
                </button>
                <button type="button" class="btn" disabled={busy() === did} onClick={(e) => void answer(did, false, e.currentTarget.closest('li'))}>
                  Decline<span class="sr"> {who()}’s request</span>
                </button>
              </li>
            )
          }}
        </For>
      </ul>
      <Show when={error()}>
        <p class="setting-error-inline" role="alert">
          {error()}
        </p>
      </Show>
    </>
  )
}
