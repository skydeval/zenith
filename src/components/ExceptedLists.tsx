import {A} from '@solidjs/router'
import {createResource, createSignal, For, Show} from 'solid-js'

import {getCurrentClients} from '#/horizon/routing/current-clients'

import {app} from '../lexicons'
import {Dialog} from './Dialog'

/*
 * Bluesky lifts a list block while the list's subscriber follows the person on
 * it. Prism (from Farsight) names those lists: here, the block lists this
 * profile subscribes to that have you on them, which don't apply while they
 * follow you. A note beside "Follows you", opening the lists.
 */

type Excepted = {uri: string; name?: string}

/** `at://<owner>/app.bsky.graph.list/<rkey>` as the list's page. */
function listHref(uri: string): string | undefined {
  const m = /^at:\/\/([^/]+)\/app\.bsky\.graph\.list\/([^/]+)$/.exec(uri)
  return m ? `/profile/${m[1]}/lists/${m[2]}` : undefined
}

const cache = new Map<string, Promise<Excepted[]>>()

async function exceptedFor(did: string): Promise<Excepted[]> {
  const c = getCurrentClients()
  if (!c || did === c.did) return []
  const key = `${c.did} ${did}`
  let hit = cache.get(key)
  if (!hit) {
    hit = (async () => {
      const r = (await c.prismClient.call(app.bsky.graph.getRelationships, {actor: c.did, others: [did]} as never)) as {
        relationships?: {blockedByListExcepted?: string[]}[]
      }
      const uris = r.relationships?.[0]?.blockedByListExcepted ?? []
      return Promise.all(
        uris.map(async (uri) => {
          const l = (await (c.appviewClient.call(app.bsky.graph.getList, {list: uri, limit: 1} as never) as Promise<unknown>).catch(() => undefined)) as
            | {list?: {name?: string}}
            | undefined
          return {uri, name: l?.list?.name}
        }),
      )
    })().catch(() => [])
    cache.set(key, hit)
    setTimeout(() => cache.delete(key), 5 * 60_000)
  }
  return hit
}

export function ExceptedListsNote(props: {did: string; name: string}) {
  const [lists] = createResource(() => props.did, exceptedFor)
  const [open, setOpen] = createSignal(false)
  const count = () => lists()?.length ?? 0
  return (
    <Show when={count()}>
      <button
        type="button"
        class="pill profile-follows profile-excepted"
        aria-haspopup="dialog"
        aria-label={`You're on ${count() === 1 ? 'a block list' : `${count()} block lists`} they subscribe to, not applied while they follow you. Show ${count() === 1 ? 'it' : 'them'}`}
        onClick={() => setOpen(true)}
      >
        {count() === 1 ? 'Block list excepted' : `${count()} block lists excepted`}
      </button>
      <Dialog
        open={open()}
        onClose={() => setOpen(false)}
        title="Block lists you're on"
        description={`${props.name} subscribes to ${count() === 1 ? 'a block list' : 'block lists'} that you're on. Because they follow you, Bluesky doesn't apply ${count() === 1 ? 'it' : 'them'} to you. If they unfollow you, the block applies again.`}
      >
        <ul class="member-list">
          <For each={lists()}>
            {(l) => (
              <li>
                <Show when={listHref(l.uri)} fallback={<span>{l.name ?? 'A block list'}</span>}>
                  {(href) => (
                    <A href={href()} onClick={() => setOpen(false)}>
                      {l.name ?? 'A block list'}
                    </A>
                  )}
                </Show>
              </li>
            )}
          </For>
        </ul>
        <div class="dialog-actions">
          <button type="button" class="btn primary" onClick={() => setOpen(false)}>
            Done
          </button>
        </div>
      </Dialog>
    </Show>
  )
}
