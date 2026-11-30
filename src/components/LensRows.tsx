import {i18n} from '@lingui/core'
import {createRoot, createSignal, createUniqueId, onCleanup, Show} from 'solid-js'

import {getCurrentClients} from '#/horizon/routing/current-clients'
import {type GapInfo} from '#/horizon/thread-lens/adapt'
import {getAsterPost} from '#/horizon/thread-lens/api'
import {asterOutcome, offersAster} from '#/horizon/thread-lens/aster'
import {loadEarlierLensPosts, loadMoreLensReplies, retryLensGaps} from '#/horizon/thread-lens/fetch'
import {BLOCKED_BY_A_LIST, GAP_GENERIC, GAP_TEXT, LOAD_EARLIER, LOAD_MORE_REPLIES, RETRY, ROW_FAILED} from '#/horizon/thread-lens/strings'

import {app} from '../lexicons'

import {useApp} from '../state/api-context'
import {hiddenListAtView} from '../state/umbrae-lists'
import {announceDeck} from '../state/deck'
import {focusAfter} from '../lib/focus'
import {lensSwitches} from '../state/thread-lens'
import type {PostView} from '../types'
import {PostCard} from './PostCard'

/*
 * Thread Lens rows: a placeholder in a hidden
 * post's place, worded by why it's hidden, with Retry where a retry can
 * help; and the lens's own "Load more replies" and "Load earlier posts",
 * which load into the thread in place. The placeholder never links to the
 * hidden author and does nothing when pressed.
 *
 * Where the account holds the grant and has its switch on, a placeholder
 * of the right kind also offers the server-named action that reads that
 * one post; what comes back shows in the placeholder's place under the
 * server's marker line, with its undo. Nothing of it is kept.
 */
type Qc = Parameters<typeof retryLensGaps>[0]

function useQc(): Qc | undefined {
  const {bridge} = useApp()
  return (bridge.clients as {queryClient?: Qc}).queryClient
}

/*
 * The name of the list a "blocked through a list" placeholder names: from
 * the view when it came with one, your own Umbrae list's name, or read once
 * from the AppView. Undefined while unknown, so the generic wording shows.
 */
const listNames = createRoot(() => {
  const [names, setNames] = createSignal<ReadonlyMap<string, string | null>>(new Map())
  return {names, setNames}
})
const askedLists = new Set<string>()
function listName(gap: GapInfo): string | undefined {
  const fromView = (gap.list as {name?: string} | undefined)?.name
  if (fromView) return fromView
  const uri = gap.listUri
  if (!uri) return undefined
  const mine = hiddenListAtView(uri)
  if (mine) return mine.list.name
  const known = listNames.names().get(uri)
  if (known !== undefined) return known ?? undefined
  const c = getCurrentClients()
  if (c && !askedLists.has(uri)) {
    askedLists.add(uri)
    void c.appviewClient
      .call(app.bsky.graph.getList, {list: uri as never, limit: 1})
      .then(
        (r) => (r as unknown as {list?: {name?: string}}).list?.name ?? null,
        () => null,
      )
      .then((name) => listNames.setNames((m) => new Map(m).set(uri, name)))
  }
  return undefined
}

const textOf = (gap: GapInfo) => {
  if ((gap as {listUri?: string}).listUri) {
    const name = listName(gap)
    return name ? `Blocked by the list “${name}”` : i18n._(BLOCKED_BY_A_LIST)
  }
  const d = (GAP_TEXT as Record<string, Parameters<typeof i18n._>[0] | undefined>)[gap.gap] ?? GAP_GENERIC
  return i18n._(d)
}

export function LensGap(props: {gap: GapInfo; queueId?: string; anchor?: boolean}) {
  const {bridge} = useApp()
  const qc = useQc()
  const switches = () => lensSwitches(bridge.clients.did, props.gap.uri)
  /* The action applies to this kind of placeholder, the grant is held, and the switch is on. */
  const labels = () => (offersAster(props.gap.uri, props.gap.gap) && switches().aster ? switches().asterLabels : undefined)
  const [state, setState] = createSignal<{status: 'idle' | 'loading' | 'error'} | {status: 'done'; view?: PostView}>({status: 'idle'})
  /*
   * The read starts once the pointer rests on the action or it takes focus,
   * so it's usually back by the press. Only then (not for every row shown):
   * each read counts against the server's limit and is recorded there.
   */
  let warm: {c: AbortController; p: Promise<PostView | undefined | 'error'>} | undefined
  onCleanup(() => warm?.c.abort())
  const start = () => {
    if (warm) return warm
    const did = bridge.clients.did
    const clients = getCurrentClients()
    if (!labels() || !clients || clients.did !== did) return undefined
    const c = new AbortController()
    const p = getAsterPost(clients.prismClient, did, props.gap.uri, c.signal).then(
      (node) => {
        const out = asterOutcome(node, props.gap.uri)
        return out.kind === 'post' ? (out.view as unknown as PostView) : undefined
      },
      () => 'error' as const,
    )
    return (warm = {c, p})
  }
  const warmUp = () => void (state().status === 'idle' && start())
  const run = () => {
    /* A read started early that failed is asked again once, at the press. */
    const early = !!warm
    const w = start()
    if (!w) return
    setState({status: 'loading'})
    void w.p.then((view) => {
      if (w.c.signal.aborted) return
      /* Read once per press: the next press asks again. */
      warm = undefined
      if (view === 'error' && early) return run()
      if (view === 'error') {
        setState({status: 'error'})
        announceDeck(i18n._(ROW_FAILED))
        return
      }
      const hadFocus = document.activeElement === actionBtn
      setState({status: 'done', view})
      /* Said through the shared live region (a status made along with its words isn't read). */
      if (!view) announceDeck('Still unavailable')
      /* The placeholder became the post: its undo is where the action was. */
      else if (hadFocus) focusAfter(() => undoBtn)
    })
  }
  let actionBtn: HTMLButtonElement | undefined
  /* Each row is named by its own words (once), not a copy of them. */
  const gid = createUniqueId()
  let undoBtn: HTMLButtonElement | undefined
  const shown = () => {
    const s = state()
    return labels() && s.status === 'done' ? s.view : undefined
  }
  return (
    <Show
      when={shown()}
      fallback={
        <div class="post post-hidden lens-gap" classList={{anchor: !!props.anchor}} role="group" aria-labelledby={`${gid}-t`}>
          <span id={`${gid}-t`}>{textOf(props.gap)}</span>
          <span class="lens-gap-actions">
            <Show when={state().status === 'error' || (state().status === 'done' && !shown())}>
              <span class="muted">
                {state().status === 'error' ? i18n._(ROW_FAILED) : 'Still unavailable'}
              </span>
            </Show>
            <Show when={props.gap.retryable && qc}>
              <button type="button" class="btn" onClick={() => retryLensGaps(qc!, props.queueId, {uri: props.gap.uri})}>
                {i18n._(RETRY)}
              </button>
            </Show>
            <Show when={labels()}>
              {(l) => (
                <button type="button" class="btn" ref={actionBtn} aria-disabled={state().status === 'loading'} aria-busy={state().status === 'loading'} onPointerEnter={warmUp} onFocus={warmUp} onClick={() => state().status !== 'loading' && run()}>
                  {l().action}
                </button>
              )}
            </Show>
          </span>
        </div>
      }
    >
      {(view) => (
        <div class="lens-shown">
          {/* The same bar as the placeholder it replaced, with its undo where that one's action was. */}
          <div class="post post-hidden lens-gap lens-marker" role="group" aria-labelledby={`${gid}-m`}>
            <span id={`${gid}-m`}>{labels()!.marker}</span>
            <span class="lens-gap-actions">
              <button
                type="button"
                class="btn"
                ref={undoBtn}
                onClick={() => {
                  setState({status: 'idle'})
                  focusAfter(() => actionBtn)
                }}
              >
                {labels()!.undo}
              </button>
            </span>
          </div>
          {/* Shown to look at: its counts open who interacted, but nothing can be done to it from here. */}
          <PostCard post={view()} variant={props.anchor ? 'focus' : 'reply'} lookOnly="You can’t interact with this post" />
        </div>
      )}
    </Show>
  )
}

/** The lens's own "Load more replies" (under a post) or "Load earlier posts" (above the top one). */
export function LensMore(props: {kind: 'replies' | 'parents'; uri: string; depth: number; below: number; queueId?: string}) {
  const qc = useQc()
  const [busy, setBusy] = createSignal(false)
  const load = () => {
    if (!qc || busy()) return
    setBusy(true)
    const ok =
      props.kind === 'replies'
        ? loadMoreLensReplies(qc, props.queueId, {uri: props.uri, depth: props.depth, below: props.below})
        : loadEarlierLensPosts(qc, props.queueId, {uri: props.uri})
    if (!ok) setBusy(false)
  }
  /*
   * Once what it loads is in, this row goes: if it had focus, focus moves on
   * to the first post that came in (the next row for replies, the top of
   * the parents for earlier posts), not the page body.
   */
  let btn: HTMLButtonElement | undefined
  onCleanup(() => {
    if (!btn || document.activeElement !== btn) return
    const row = btn.closest('li')
    const after = btn.nextElementSibling
    focusAfter([
      () => (props.kind === 'replies' ? row?.nextElementSibling?.querySelector('a.post-name') : after?.querySelector('a.post-name')),
      () => row?.querySelector('a.post-name'),
    ])
  })
  return (
    <button type="button" ref={btn} class="more-replies linklike" aria-disabled={busy()} aria-busy={busy()} onClick={load}>
      {i18n._(props.kind === 'replies' ? LOAD_MORE_REPLIES : LOAD_EARLIER)}
    </button>
  )
}
