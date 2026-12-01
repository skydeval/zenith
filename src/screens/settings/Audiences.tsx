import {createEffect, createResource, createSignal, For, on, onCleanup, Show, untrack} from 'solid-js'

import {
  audienceEditAvailable,
  type AudienceEntry,
  audienceLabel,
  createListAudience,
  deleteAudience,
  isEditableAudience,
  MAX_MEMBERS,
  orderAudiences,
  updateListAudience,
} from '#/horizon/private/api/audiences'
import {servesFeature, subscribePrismFeatures} from '#/horizon/routing/features'
import {getWriteRoute, subscribeWriteRoutes} from '#/horizon/routing/write-route'

import {Avatar} from '../../components/Avatar'
import {Dialog} from '../../components/Dialog'
import {Group, SettingsPage} from '../../components/settings'
import {listAudiences} from '../../horizon/compose'
import {canPostKryphocron} from '../../horizon/posting'
import {app} from '../../lexicons'
import {focusAfter, neighbourOf} from '../../lib/focus'
import {displayName} from '../../lib/paths'
import {useApp} from '../../state/api-context'
import type {ProfileBasic} from '../../types'

/*
 * Audiences: your audiences, standing ones first, then your lists, each
 * list's people, and New list, Edit and Delete where they apply. Every write
 * goes through the shared audiences module (createListAudience,
 * updateListAudience, deleteAudience).
 */
function useTick(subscribe: (l: () => void) => () => void) {
  const [tick, setTick] = createSignal(0)
  onCleanup(subscribe(() => setTick((t) => t + 1)))
  return tick
}

export function AudiencesSettings() {
  const {bridge} = useApp()
  const c = bridge.clients
  const clients = () => ({did: c.did, pdsClient: c.pdsClient, prismClient: c.prismClient})
  const features = useTick(subscribePrismFeatures)
  const routes = useTick(subscribeWriteRoutes)
  const onPrism = () => (features(), servesFeature('private.audiences', c.did))
  const editable = () => (routes(), audienceEditAvailable(getWriteRoute(c.did).repoRoute, onPrism()))
  const offered = () => canPostKryphocron(bridge)

  const [audiences, {refetch, mutate}] = createResource(() => listAudiences(bridge))
  const ordered = () => orderAudiences(audiences.error ? [] : (audiences() ?? []))
  const label = (e: AudienceEntry) => audienceLabel(e, {isSelf: true})

  const [editing, setEditing] = createSignal<AudienceEntry | 'new'>()
  const [deleting, setDeleting] = createSignal<AudienceEntry>()
  const [showing, setShowing] = createSignal<AudienceEntry>()
  const [error, setError] = createSignal<string>()
  /* A delete failure, shown in the delete dialog (the page behind it can't be seen or read). */
  const [deleteError, setDeleteError] = createSignal<string>()
  /* The row whose Delete opened the dialog, so focus can go to its neighbour once it's gone. */
  let deleteRow: Element | null = null

  const remove = async (entry: AudienceEntry) => {
    setError(undefined)
    setDeleteError(undefined)
    try {
      await deleteAudience(c.queryClient as never, clients(), entry.uri)
      /* The dialog hands focus back to a Delete that's gone: the next row's instead, else New list. */
      focusAfter([neighbourOf(deleteRow, 'button.danger'), '#new-audience-list', 'section.settings h1'])
      mutate((list) => list?.filter((e) => e.uri !== entry.uri))
      void refetch()
      setDeleting(undefined)
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : String(e))
    }
  }

  const Row = (props: {entry: AudienceEntry}) => (
    <li class="account-row">
      <span>
        <b>{label(props.entry)}</b>
        <Show when={props.entry.mode === 'list'}>
          <span class="muted account-value">
            {props.entry.members.length} {props.entry.members.length === 1 ? 'person' : 'people'}
          </span>
        </Show>
      </span>
      <span class="saved-feed-actions">
        <Show when={props.entry.mode === 'list'}>
          <button type="button" class="btn" onClick={() => setShowing(props.entry)}>
            People<span class="sr"> on {label(props.entry)}</span>
          </button>
        </Show>
        <Show when={editable() && isEditableAudience(props.entry)}>
          <button type="button" class="btn" onClick={() => setEditing(props.entry)}>
            Edit<span class="sr"> {label(props.entry)}</span>
          </button>
        </Show>
        <Show when={editable()}>
          <button
            type="button"
            class="btn danger"
            onClick={(e) => {
              deleteRow = e.currentTarget.closest('li')
              setDeleteError(undefined)
              setDeleting(props.entry)
            }}
          >
            Delete<span class="sr"> {label(props.entry)}</span>
          </button>
        </Show>
      </span>
    </li>
  )

  return (
    <SettingsPage title="Audiences" back={{href: '/moderation/interaction-settings', label: 'Interaction settings'}}>
      <Show
        when={offered()}
        fallback={<p class="setting-tip">Kryphocron posting isn’t available right now, so new lists can’t be made. Your audiences are still listed here.</p>}
      >
        <div class="settings-group">
          <p class="muted setting-desc">Audiences are the people your kryphocron posts can be shown to. Make a list to share posts with just those people.</p>
          <button id="new-audience-list" type="button" class="btn primary" onClick={() => setEditing('new')}>
            New list
          </button>
        </div>
      </Show>
      <Show when={error()}>
        <p class="setting-error" role="alert">
          {error()}
        </p>
      </Show>
      <Show
        when={!audiences.error}
        fallback={
          <div class="settings-group">
            <p>Your audiences couldn’t be loaded.</p>
            <button type="button" class="btn" onClick={() => void refetch()}>
              Try again
            </button>
          </div>
        }
      >
        <Show when={!audiences.loading} fallback={<p class="muted pad">Loading…</p>}>
          <Show when={ordered().standing.length || ordered().lists.length} fallback={<p class="muted pad">You haven’t used any audiences yet.</p>}>
            <Show when={ordered().standing.length}>
              <Group title="Standing audiences">
                <ul class="account-rows">
                  <For each={ordered().standing}>{(e) => <Row entry={e} />}</For>
                </ul>
              </Group>
            </Show>
            <Show when={ordered().lists.length}>
              <Group title="Lists">
                <ul class="account-rows">
                  <For each={ordered().lists}>{(e) => <Row entry={e} />}</For>
                </ul>
              </Group>
            </Show>
          </Show>
        </Show>
      </Show>

      <Dialog
        open={!!deleting()}
        onClose={() => setDeleting(undefined)}
        title={`Delete ${deleting() ? label(deleting()!) : ''}?`}
        description="Kryphocron posts shared with this audience will be visible only to you. This can’t be undone."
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

      <Dialog open={!!showing()} onClose={() => setShowing(undefined)} title={showing() ? label(showing()!) : ''}>
        <Show when={showing()}>{(e) => <MemberList entry={e()} onPrism={onPrism()} />}</Show>
        <div class="dialog-actions">
          <button type="button" class="btn" onClick={() => setShowing(undefined)}>
            Close
          </button>
        </div>
      </Dialog>

      <Dialog open={!!editing()} onClose={() => setEditing(undefined)} title={editing() === 'new' ? 'New list' : 'Edit list'}>
        <Show when={editing()} keyed>
          {(target) => (
            <ListEditor
              entry={target === 'new' ? undefined : target}
              onCancel={() => setEditing(undefined)}
              onSave={async (name, members) => {
                if (target === 'new') await createListAudience(c.queryClient as never, clients(), {name, members})
                else await updateListAudience(c.queryClient as never, clients(), {entry: target, name, members})
                setEditing(undefined)
                void refetch()
              }}
            />
          )}
        </Show>
      </Dialog>
    </SettingsPage>
  )
}

function useProfiles(dids: () => string[]) {
  const {bridge} = useApp()
  return createResource(
    () => dids().join(' '),
    async () => {
      const all = dids()
      const out: ProfileBasic[] = []
      for (let i = 0; i < all.length; i += 25) {
        const res = (await bridge.clients.appviewClient.call(app.bsky.actor.getProfiles, {actors: all.slice(i, i + 25) as never})) as unknown as {
          profiles: ProfileBasic[]
        }
        out.push(...res.profiles)
      }
      return out
    },
  )[0]
}

function MemberList(props: {entry: AudienceEntry; onPrism: boolean}) {
  const people = useProfiles(() => props.entry.members)
  return (
    <>
      <p class="muted">{props.onPrism ? 'Only you can see who is on this list.' : 'Anyone can see who is on this list.'}</p>
      <Show when={props.entry.members.length} fallback={<p class="muted">No one is on this list.</p>}>
        <Show when={!people.error} fallback={<p class="muted">Couldn’t load the people on this list.</p>}>
          <ul class="member-list">
            <For each={people()}>
              {(p) => (
                <li class="member">
                  <Avatar profile={p} size={32} />
                  <span>
                    <b>{displayName(p)}</b> <span class="muted">@{p.handle}</span>
                  </span>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </Show>
    </>
  )
}

/**
 * Also used by the composer's New list, and for Umbrae groups (`noun`
 * 'group', `max` its member limit).
 */
export function ListEditor(props: {
  entry?: Pick<AudienceEntry, 'name' | 'members'>
  /** `followers`: Umbrae's approved followers, with no name. `feed`: a community feed's authors. */
  noun?: 'list' | 'group' | 'followers' | 'feed'
  max?: number
  onCancel: () => void
  onSave: (name: string, members: string[]) => Promise<void>
}) {
  const noun = () => props.noun ?? 'list'
  const max = () => props.max ?? MAX_MEMBERS
  const {bridge} = useApp()
  const [name, setName] = createSignal(props.entry?.name ?? '')
  const [members, setMembers] = createSignal<string[]>([...(props.entry?.members ?? [])])
  const [query, setQuery] = createSignal('')
  const [error, setError] = createSignal<string>()
  const [busy, setBusy] = createSignal(false)
  /*
   * Lookups here are plain signals filled by a fetch, never resources: a
   * resource loading suspends the nearest boundary, which in a column is
   * the whole column (it flashed at every letter typed).
   */
  /* Everyone known by profile: those added from search at once, the list's people as they're looked up. */
  const [added, setAdded] = createSignal(new Map<string, ProfileBasic>(), {equals: false})
  createEffect(
    on(members, (list) => {
      const missing = list.filter((d) => !untrack(added).has(d))
      for (let i = 0; i < missing.length; i += 25) {
        void bridge.clients.appviewClient
          .call(app.bsky.actor.getProfiles, {actors: missing.slice(i, i + 25) as never})
          .then(
            (res) => setAdded((m) => ((res as unknown as {profiles: ProfileBasic[]}).profiles.forEach((p) => m.set(p.did, p)), m)),
            () => {},
          )
      }
    }),
  )
  /* Search as you type, a moment after the last letter; only the newest search's answer is shown. */
  const [results, setResults] = createSignal<ProfileBasic[]>([])
  const [searching, setSearching] = createSignal(false)
  const [searchFailed, setSearchFailed] = createSignal(false)
  let searchTimer: ReturnType<typeof setTimeout> | undefined
  let searchSeq = 0
  onCleanup(() => clearTimeout(searchTimer))
  createEffect(
    on(
      query,
      (raw) => {
        clearTimeout(searchTimer)
        const q = raw.trim()
        const n = ++searchSeq
        if (!q) {
          setResults([])
          setSearching(false)
          setSearchFailed(false)
          return
        }
        setSearching(true)
        searchTimer = setTimeout(() => {
          /* A whole handle or DID is also looked up directly and put first: search may not know a new account yet. */
          const exact = q.replace(/^@/, '')
          const looksExact = /^did:[a-z]+:/.test(exact) || /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(exact)
          const direct = looksExact
            ? bridge.clients.appviewClient.call(app.bsky.actor.getProfile, {actor: exact as never}).then(
                (p) => p as unknown as ProfileBasic,
                () => undefined,
              )
            : Promise.resolve(undefined)
          Promise.all([bridge.clients.appviewClient.call(app.bsky.actor.searchActorsTypeahead, {q, limit: 8}), direct]).then(
            ([res, hit]) => {
              if (n !== searchSeq) return
              const listed = (res as unknown as {actors: ProfileBasic[]}).actors
              const all = hit && !listed.some((a) => a.did === hit.did) ? [hit, ...listed] : listed
              setResults(all.filter((a) => a.did !== bridge.clients.did))
              setSearchFailed(false)
              setSearching(false)
            },
            () => {
              if (n !== searchSeq) return
              setResults([])
              setSearchFailed(true)
              setSearching(false)
            },
          )
        }, 150)
      },
      {defer: true},
    ),
  )
  const found = () => {
    if (!query().trim() || searching()) return ''
    if (searchFailed()) return 'Couldn’t search right now.'
    const n = results().length
    return n === 0 ? 'No people found' : n === 1 ? '1 person found' : `${n} people found`
  }
  const add = (p: ProfileBasic) => {
    if (members().includes(p.did)) return
    if (members().length >= max()) {
      setError(noun() === 'followers' ? `You can approve at most ${max()} followers.` : `A ${noun()} can have at most ${max()} people.`)
      return
    }
    setAdded((m) => m.set(p.did, p))
    setMembers((m) => [...m, p.did])
    setQuery('')
  }
  const known = added
  return (
    <form
      class="dialog-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (busy()) return
        setBusy(true)
        setError(undefined)
        props.onSave(name(), members()).then(
          () => setBusy(false),
          (err) => {
            setBusy(false)
            setError(err instanceof Error ? err.message : String(err))
          },
        )
      }}
    >
      <Show when={noun() !== 'followers'}>
        <label for="audience-name" class="field-label">
          {noun() === 'group' ? 'Group name' : noun() === 'feed' ? 'Feed name' : 'List name'}
        </label>
        <input id="audience-name" class="input" value={name()} onInput={(e) => setName(e.currentTarget.value)} autocomplete="off" />
      </Show>
      <label for="audience-search" class="field-label">
        {noun() === 'followers' ? 'Approve people' : 'Add people'}
      </label>
      <input
        id="audience-search"
        class="input"
        type="search"
        value={query()}
        onInput={(e) => setQuery(e.currentTarget.value)}
        autocomplete="off"
        aria-controls="audience-results"
      />
      {/* A count, not the whole list, read out as results come (its own region: this is in a dialog). */}
      <span class="sr" role="status">
        {found()}
      </span>
      <ul id="audience-results" class="member-list" aria-label="Search results">
        <For each={results()}>
          {(p) => (
            <li>
              {/* The whole row adds them: its Add is how it looks, not a button of its own. */}
              <button
                type="button"
                class="member member-pick"
                aria-disabled={members().includes(p.did) ? 'true' : undefined}
                onClick={() => {
                  if (members().includes(p.did)) return
                  /* Adding clears the search, so these results go: back to the search field. */
                  focusAfter('#audience-search')
                  add(p)
                }}
              >
                <Avatar profile={p} size={28} noCard />
                <span class="member-name">
                  <span class="sr">{members().includes(p.did) ? (noun() === 'followers' ? 'Approved: ' : 'Added: ') : noun() === 'followers' ? 'Approve ' : 'Add '}</span>
                  {displayName(p)} <span class="muted">@{p.handle}</span>
                </span>
                <span class="btn" aria-hidden="true">
                  {members().includes(p.did) ? (noun() === 'followers' ? 'Approved' : 'Added') : noun() === 'followers' ? 'Approve' : 'Add'}
                </span>
              </button>
            </li>
          )}
        </For>
      </ul>
      <p class="field-label">
        {noun() === 'followers' ? 'Approved followers' : noun() === 'group' ? 'In this group' : noun() === 'feed' ? 'Can post to this feed' : 'On this list'} ({members().length})
      </p>
      <ul class="member-list" aria-label={noun() === 'followers' ? 'Your approved followers' : noun() === 'group' ? 'People in this group' : noun() === 'feed' ? 'People who can post to this feed' : 'People on this list'}>
        <For each={members()}>
          {(did) => {
            const p = () => known().get(did)
            return (
              <li class="member">
                <Show when={p()}>{(pp) => <Avatar profile={pp()} size={28} />}</Show>
                <span class="member-name">{p() ? `${displayName(p()!)} @${p()!.handle}` : did}</span>
                <button
                  type="button"
                  class="btn"
                  onClick={(e) => {
                    /* The next person's Remove (or the one before), else the search field. */
                    focusAfter([neighbourOf(e.currentTarget.closest('li'), 'button'), '#audience-search'])
                    setMembers((m) => m.filter((x) => x !== did))
                  }}
                >
                  Remove<span class="sr"> {p() ? displayName(p()!) : did}</span>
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
      <div class="dialog-actions">
        <button type="button" class="btn" onClick={() => props.onCancel()}>
          Cancel
        </button>
        <button type="submit" class="btn primary" disabled={busy()} aria-busy={busy()}>
          {busy() ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  )
}
