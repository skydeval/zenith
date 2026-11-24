import {createResource, createSignal, For, Show} from 'solid-js'

import {deleteDraft, type DraftSummary, listDrafts} from '../horizon/drafts'
import {ago, now} from '../lib/time'
import {useApp} from '../state/api-context'
import {showError} from '../state/interactions'
import {focusAfter, neighbourOf} from '../lib/focus'
import {Dialog} from './Dialog'

/*
 * the shared drafts list: each saved draft with its first lines, when it was
 * saved, and whether it was kryphocron; open one into the composer, or
 * delete it (which asks first).
 */
export function DraftsDialog(props: {onOpen: (d: DraftSummary) => void; onClose: () => void}) {
  const {bridge} = useApp()
  const [page, {mutate}] = createResource(() => listDrafts(bridge))
  const [deleting, setDeleting] = createSignal<DraftSummary>()
  const drafts = () => (page.error ? [] : (page()?.drafts ?? []))
  /* Where focus goes once a draft is deleted: the next draft (or the one before), else Close. */
  let after: Element | null = null
  let closeBtn: HTMLButtonElement | undefined
  const remove = (d: DraftSummary) => {
    focusAfter([after, closeBtn])
    setDeleting(undefined)
    const before = page()
    mutate((p) => (p ? {...p, drafts: p.drafts.filter((x) => x.id !== d.id)} : p))
    void deleteDraft(bridge, d.id).catch(() => {
      mutate(before)
      showError('Failed to delete draft')
    })
  }
  return (
    <Dialog open onClose={props.onClose} title="Drafts">
      <Show when={!page.loading} fallback={<p class="muted">Loading…</p>}>
        <Show when={!page.error} fallback={<p class="muted">Couldn’t load your drafts.</p>}>
          <ul class="pick-list" aria-label="Your drafts">
            <For each={drafts()} fallback={<li class="muted">No drafts yet.</li>}>
              {(d) => {
                const first = () => d.posts[0]?.text.split('\n').find((l) => l.trim()) || '(No text)'
                return (
                  <li class="draft-row">
                    <button type="button" class="pick-row" onClick={() => props.onOpen(d)}>
                      <span class="draft-text">
                        <b>{first()}</b>
                        <span class="muted">
                          <Show when={d.kryphocron}>
                            <span class="kryph-badge">Kryphocron</span>{' '}
                          </Show>
                          {d.posts.length > 1 ? `${d.posts.length} posts · ` : ''}
                          <Show when={d.updatedAt}>{(t) => <time datetime={t()}>{ago(t(), now())}</time>}</Show>
                        </span>
                      </span>
                    </button>
                    <button type="button" class="btn" aria-label={`Delete draft: ${first()}`} onClick={(e) => {
                        after = neighbourOf(e.currentTarget.closest('li'), '.pick-row')
                        setDeleting(d)
                      }}
                    >
                      Delete
                    </button>
                  </li>
                )
              }}
            </For>
          </ul>
        </Show>
      </Show>
      <div class="dialog-actions">
        <button ref={closeBtn} type="button" class="btn" onClick={props.onClose}>
          Close
        </button>
      </div>
      <Show when={deleting()}>
        {(d) => (
          <Dialog open onClose={() => setDeleting(undefined)} title="Delete draft?" description="This draft will be permanently deleted.">
            <div class="dialog-actions">
              <button type="button" class="btn" onClick={() => setDeleting(undefined)}>
                Cancel
              </button>
              <button type="button" class="btn danger" onClick={() => remove(d())}>
                Delete
              </button>
            </div>
          </Dialog>
        )}
      </Show>
    </Dialog>
  )
}
