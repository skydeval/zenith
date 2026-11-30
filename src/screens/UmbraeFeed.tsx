import {A, useNavigate, useParams} from '@solidjs/router'
import {createEffect, createMemo, createResource, createSignal, createUniqueId, For, onCleanup, Show} from 'solid-js'

import {getCurrentClients} from '#/horizon/routing/current-clients'

import {Dialog} from '../components/Dialog'
import {FeedList} from '../components/FeedList'
import {umbraeAvailable, umbraeReadable} from '../horizon/umbrae'
import {profilePath} from '../lib/paths'
import {showError, showMessage} from '../state/interactions'
import {setScreenTitle} from '../state/titles'
import {makePrismUmbraeFeed, readableFeed, umbraeFeedOf} from '../state/umbrae-feeds'
import {audienceChoices, type FeedGeneratorView, removeUmbraeRecord, umbraeFeeds, umbraeRecordsVersion} from '../state/umbrae-records'

/*
 * Umbrae feeds (v0.10.6): a feed of the Umbrae posts in one of your
 * audiences (your followers, a group, or a community you write in), seen
 * only by that audience. Prism answers it; each reader gets the posts they
 * may see.
 */

export const umbraeFeedPath = (uri: string) => `/umbrae-feed/${encodeURIComponent(uri)}`

const AUDIENCE_WORD: Record<string, string> = {followers: 'followers', group: 'a group', community: 'a community', everyone: 'everyone with Umbrae'}

/** Umbrae feeds you may see. */
function useUmbraeFeeds() {
  const [feeds] = createResource(
    () => (umbraeReadable() ? umbraeRecordsVersion() + 1 : undefined),
    () => umbraeFeeds().catch(() => [] as FeedGeneratorView[]),
  )
  return feeds
}

/** Feeds → Umbrae feeds: the ones you may see, and New Umbrae feed. */
export function UmbraeFeedRows() {
  const feeds = useUmbraeFeeds()
  const [making, setMaking] = createSignal(false)
  return (
    <Show when={umbraeAvailable() || feeds()?.length}>
      <h3 class="group-title">Umbrae feeds</h3>
      <Show when={umbraeAvailable()}>
        <div class="pad">
          <button type="button" class="btn" onClick={() => setMaking(true)}>
            New Umbrae feed
          </button>
        </div>
      </Show>
      <Show when={feeds()?.length} fallback={<p class="muted pad">No Umbrae feeds yet. One shows the Umbrae posts of an audience you choose, only to that audience.</p>}>
        <ul class="people" aria-label="Umbrae feeds">
          <For each={feeds()}>
            {(f) => (
              <li class="person">
                <A href={umbraeFeedPath(f.uri)} class="person-link">
                  <span class="person-names">
                    <b>{f.displayName}</b>
                    <span class="handle">
                      by @{f.creator.handle} · for {AUDIENCE_WORD[f.audience] ?? f.audience}
                    </span>
                    <Show when={f.description}>{(d) => <span class="person-bio">{d()}</span>}</Show>
                  </span>
                </A>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={making()}>
        <MakeFeedDialog onClose={() => setMaking(false)} />
      </Show>
    </Show>
  )
}

function MakeFeedDialog(props: {onClose: () => void}) {
  const id = createUniqueId()
  const navigate = useNavigate()
  const [name, setName] = createSignal('')
  const [description, setDescription] = createSignal('')
  const [audience, setAudience] = createSignal<string>()
  const chosen = () => audience() ?? audienceChoices()[0]?.value
  const [busy, setBusy] = createSignal(false)
  const go = async (e: Event) => {
    e.preventDefault()
    const a = chosen()
    if (busy() || !name().trim() || !a) return
    setBusy(true)
    try {
      const made = await makePrismUmbraeFeed({audience: a, displayName: name(), description: description()})
      showMessage('Umbrae feed made')
      props.onClose()
      navigate(umbraeFeedPath(made.uri))
    } catch (err) {
      showError(err instanceof Error ? err.message : 'The feed couldn’t be made.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open onClose={props.onClose} title="New Umbrae feed" description="The Umbrae posts of the audience you choose, newest first. Only that audience sees the feed, and each person sees the posts they can see.">
      <form class="dialog-form" onSubmit={(e) => void go(e)}>
        <div class="form-field">
          <label for={`${id}-n`} class="form-label">
            Name
          </label>
          <input id={`${id}-n`} class="input" maxLength={24} value={name()} onInput={(e) => setName(e.currentTarget.value)} />
        </div>
        <div class="form-field">
          <label for={`${id}-d`} class="form-label">
            Description
          </label>
          <textarea id={`${id}-d`} class="input" maxLength={300} rows={3} value={description()} onInput={(e) => setDescription(e.currentTarget.value)} />
        </div>
        <div class="form-field">
          <label for={`${id}-a`} class="form-label">
            Whose posts, and who sees it
          </label>
          <span class="form-select-wrap">
            <select id={`${id}-a`} class="form-select" value={chosen() ?? ''} onChange={(e) => setAudience(e.currentTarget.value)}>
              <For each={audienceChoices()}>{(c) => <option value={c.value}>{c.label}</option>}</For>
            </select>
          </span>
        </div>
        <div class="dialog-actions">
          <button type="button" class="btn" onClick={props.onClose}>
            Cancel
          </button>
          <button type="submit" class="btn primary" aria-disabled={busy() || !name().trim() || !chosen()} aria-busy={busy()}>
            Make it
          </button>
        </div>
      </form>
    </Dialog>
  )
}

export function UmbraeFeedScreen() {
  const params = useParams<{id: string}>()
  const navigate = useNavigate()
  const titleId = createUniqueId()
  const uri = () => decodeURIComponent(params.id)
  /* A feed just made reaches prism a moment later: look again for a while before saying it can't be seen. */
  const [tries, setTries] = createSignal(0)
  const [feeds] = createResource(
    () => (umbraeReadable() ? {v: umbraeRecordsVersion(), t: tries()} : undefined),
    () => umbraeFeeds().catch(() => [] as FeedGeneratorView[]),
  )
  const found = () => feeds()?.find((f) => f.uri === uri())
  const waiting = () => !found() && tries() < 10
  createEffect(() => {
    if (feeds.loading || feeds() === undefined || !waiting()) return
    const t = setTimeout(() => setTries((n) => n + 1), 2000)
    onCleanup(() => clearTimeout(t))
  })
  createEffect(() => {
    const g = found()
    if (g) setScreenTitle(g.displayName)
  })
  const [readable] = createResource(() => found()?.service, (s) => readableFeed(s))
  const posts = createMemo(() => {
    const g = found()
    return g && readable() ? umbraeFeedOf(g) : undefined
  })
  const own = () => found()?.creator.did === getCurrentClients()?.did
  const [confirmDelete, setConfirmDelete] = createSignal(false)
  const remove = async (g: FeedGeneratorView) => {
    setConfirmDelete(false)
    try {
      await removeUmbraeRecord(g.uri)
      showMessage('Feed deleted')
      navigate('/feeds')
    } catch (e) {
      showError(e instanceof Error ? e.message : 'That didn’t work. Try again.')
    }
  }
  return (
    <section aria-labelledby={titleId}>
      <Show when={found() || (!feeds.loading && !waiting())} fallback={<p class="muted pad">Loading…</p>}>
        <Show
          when={found()}
          fallback={
            <p class="muted pad" id={titleId}>
              This feed was deleted or isn’t one you can see.
            </p>
          }
        >
          {(g) => (
            <>
              <header class="list-head">
                <div>
                  <h1 id={titleId}>{g().displayName}</h1>
                  <p class="muted">
                    <span class="kryph-badge hidden-badge">Umbrae feed</span> by <A href={profilePath(g().creator.did)}>@{g().creator.handle}</A> · for {AUDIENCE_WORD[g().audience] ?? g().audience}
                  </p>
                  <Show when={g().description}>
                    <p class="profile-bio">{g().description}</p>
                  </Show>
                </div>
                <Show when={own()}>
                  <div class="profile-actions">
                    <button type="button" class="btn danger" onClick={() => setConfirmDelete(true)}>
                      Delete
                    </button>
                  </div>
                </Show>
              </header>
              <Show when={readable() !== false} fallback={<p class="muted pad">This feed is answered by another app, so it can’t be read here.</p>}>
                <Show when={posts()} keyed fallback={<p class="muted pad">Loading…</p>}>
                  {(f) => <FeedList feed={f} label={`Posts in ${g().displayName}`} empty="No Umbrae posts here you can see yet." />}
                </Show>
              </Show>
              <Dialog open={confirmDelete()} onClose={() => setConfirmDelete(false)} title="Delete this feed?" description="The posts in it stay where they are.">
                <div class="dialog-actions">
                  <button type="button" class="btn" onClick={() => setConfirmDelete(false)}>
                    Cancel
                  </button>
                  <button type="button" class="btn danger" onClick={() => void remove(g())}>
                    Delete
                  </button>
                </div>
              </Dialog>
            </>
          )}
        </Show>
      </Show>
    </section>
  )
}
