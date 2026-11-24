import {createEffect, createSignal, For, on, onCleanup, Show} from 'solid-js'

import {privateRouteNote} from '#/horizon/private/composer/blockers'
import {
  beginOutboxEdit,
  checkOutboxEntry,
  deletePostedOutboxEntry,
  discardOutboxEntry,
  getOutboxVersion,
  heldLockNames,
  listUnsent,
  outboxViewForUri,
  type OutboxSeen,
  type OutboxView,
  outboxNextUse,
  removeOutboxEntryFromDevice,
  retryOutboxEntry,
  subscribeOutbox,
  watchOutboxRecords,
} from '#/horizon/private/outbox'
import {outboxEntryActions} from '#/horizon/private/outbox/actions'
import {getWriteRoute, subscribeWriteRoutes} from '#/horizon/routing/write-route'
import {getPendingPost, pendingPhase, subscribePrivateStores} from '#/horizon/private/store'
import {sendingText, undecidedText} from '#/horizon/private/outbox/texts'

import {focusAfter, neighbourOf} from '../lib/focus'
import {announceDeck} from '../state/deck'
import {openComposer} from '../state/reply'
import type {PostView} from '../types'
import {Dialog} from './Dialog'

/*
 * Unsent: the account's kryphocron posts that
 * weren't posted or were only partly posted, kept on this device only, with
 * the shared table of what each row offers (`outboxEntryActions`) and
 * the shared outbox doing every action. Opening it counts as the account's
 * next use. Discard, Delete what was posted and Remove ask first.
 */
function useTick(subscribe: (l: () => void) => () => void) {
  const [tick, setTick] = createSignal(0)
  onCleanup(subscribe(() => setTick((t) => t + 1)))
  return tick
}

/** The account's Unsent entries, kept current with the outbox and other tabs' run locks. */
export function useUnsent(did: () => string | undefined) {
  const outbox = useTick(subscribeOutbox)
  const [held, setHeld] = createSignal<ReadonlySet<string>>(new Set())
  createEffect(() => {
    outbox()
    let live = true
    void heldLockNames().then((names) => live && setHeld(names))
    onCleanup(() => (live = false))
  })
  createEffect(() => {
    const d = did()
    if (d) watchOutboxRecords(d)
  })
  return () => {
    outbox()
    getOutboxVersion()
    const d = did()
    return d ? listUnsent(d, held()) : []
  }
}

function firstLine(text: string): string {
  const line = text.split('\n').find((part) => part.trim().length > 0) ?? ''
  return line.length > 120 ? `${line.slice(0, 119)}…` : line
}

function seenOf(view: OutboxView): OutboxSeen {
  const {id, did, state, failure, present, deleting} = view.record
  return {id, did, state, failure, present, deleting}
}

type Ask = {title: string; body: string; cta: string; run: () => Promise<void>}

function UnsentRow(props: {view: OutboxView; did: string}) {
  const text = () => firstLine(props.view.record.posts[0]?.text ?? '') || '(No text)'
  const when = () => new Date(props.view.record.pressedAt).toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'})
  return (
    <li class="unsent-row" aria-label={text()}>
      <p class="unsent-text">{text()}</p>
      <p class="muted unsent-note">
        <time datetime={new Date(props.view.record.pressedAt).toISOString()}>{when()}</time>
      </p>
      <OutboxActions view={props.view} did={props.did} inUnsent />
    </li>
  )
}

/**
 * An entry's state and buttons, in Unsent and on
 * the failed post itself. `inUnsent` adds Remove from this device.
 */
export function OutboxActions(props: {view: OutboxView; did: string; inUnsent?: boolean}) {
  const routes = useTick(subscribeWriteRoutes)
  const route = () => (routes(), getWriteRoute(props.did))
  const actions = () => outboxEntryActions(props.view, route(), {inUnsent: !!props.inUnsent})
  const seen = () => seenOf(props.view)
  const [ask, setAsk] = createSignal<Ask>()
  /*
   * The button that asked, and where focus goes if its row is gone once the
   * action is through: the next entry (or the one before), else its column.
   */
  let asker: HTMLElement | undefined
  let after: Element | null = null
  const askFrom = (e: MouseEvent, a: Ask) => {
    asker = e.currentTarget as HTMLElement
    after = neighbourOf(asker.closest('.unsent-row'), 'button')
    col = asker.closest('[data-box-id]')
    setAsk(a)
  }
  let col: Element | null = null
  const refocus = () => {
    const from = asker
    const next = after
    /* Only when focus was left on the button or dropped: not if it has gone somewhere else meanwhile. */
    const now = document.activeElement
    if (now && now !== document.body && now !== from) return
    focusAfter([() => (from?.isConnected ? from : null), next, () => col?.querySelector('.unsent-list button'), () => col?.querySelector('.col-title')])
  }
  /*
   * After Retry or Check now, each change of this entry's state is said
   * aloud, and its leaving Unsent (posted) too (WCAG 4.1.3). Focus, if the
   * pressed button goes, moves to the row's other buttons or the next row.
   */
  let watching = false
  let root: HTMLDivElement | undefined
  let pressed: HTMLElement | undefined
  let pressedNext: Element | null = null
  let pressedCol: Element | null = null
  const said = () => [actions().label, actions().detail].filter(Boolean).join('. ')
  createEffect(
    on(said, (now, before) => {
      if (!watching || before === undefined || now === before) return
      announceDeck(now)
      /* The pressed button went with the old state: focus to this entry's first button now. */
      if (pressed && !pressed.isConnected && document.activeElement === document.body) focusAfter([() => root?.querySelector('.row-actions button'), root])
    }),
  )
  onCleanup(() => {
    if (!watching) return
    /* Gone from Unsent (not just off screen): it was posted. */
    const id = props.view.record.id
    if (listUnsent(props.did, new Set()).some((v) => v.record.id === id)) return
    announceDeck('Posted. It’s no longer in Unsent.')
    const now = document.activeElement
    if (!now || now === document.body || !now.isConnected) focusAfter([pressedNext, () => pressedCol?.querySelector('.unsent-list button'), () => pressedCol?.querySelector('.col-title')])
  })
  const act = (e: MouseEvent, run: () => Promise<void>) => {
    watching = true
    pressed = e.currentTarget as HTMLElement
    pressedNext = neighbourOf(pressed.closest('.unsent-row'), 'button')
    pressedCol = pressed.closest('[data-box-id]')
    void run()
  }
  const onEdit = async () => {
    const staged = await beginOutboxEdit(seen())
    if (!staged) return
    const r = staged.replyTo
    openComposer(
      r
        ? {
            replyTo: {
              uri: r.uri,
              cid: r.cid,
              author: r.author,
              record: {text: r.text, createdAt: new Date().toISOString(), langs: r.langs},
              embed: r.embed,
              indexedAt: new Date().toISOString(),
            } as PostView,
          }
        : {},
    )
  }
  return (
    <div class="outbox-actions" ref={root}>
      <p class="unsent-state">
        <b>{actions().label}</b>
      </p>
      <Show when={actions().detail}>{(d) => <p class="muted unsent-note">{d()}</p>}</Show>
      <Show when={actions().note}>{(n) => <p class="muted unsent-note">{n()}</p>}</Show>
      <Show when={actions().retry?.disabled}>
        <p class="muted unsent-note">{privateRouteNote(route())}</p>
      </Show>
      <div class="row-actions">
        <Show when={actions().retry}>
          {(r) => (
            <button type="button" class="btn primary" disabled={r().disabled} onClick={(e) => act(e, () => retryOutboxEntry(seen()))}>
              {r().finish ? 'Finish posting' : 'Retry'}
            </button>
          )}
        </Show>
        <Show when={actions().checkNow}>
          <button type="button" class="btn" onClick={(e) => act(e, () => checkOutboxEntry(seen()))}>
            Check now
          </button>
        </Show>
        <Show when={actions().edit}>
          <button type="button" class="btn" onClick={() => void onEdit()}>
            Edit
          </button>
        </Show>
        <Show when={actions().deletePosted}>
          <button
            type="button"
            class="btn danger"
            onClick={(e) =>
              askFrom(e, {
                title: 'Delete what was posted?',
                body: 'Delete the posts that were posted? The text stays on this device in Unsent.',
                cta: 'Delete',
                run: () => deletePostedOutboxEntry(seen()),
              })
            }
          >
            Delete what was posted
          </button>
        </Show>
        <Show when={actions().discard}>
          <button
            type="button"
            class="btn danger"
            onClick={(e) =>
              askFrom(e, {
                title: 'Discard this post?',
                body: 'Anything of it that was posted will be deleted, and it will be removed from this device.',
                cta: 'Discard',
                run: () => discardOutboxEntry(seen()),
              })
            }
          >
            Discard
          </button>
        </Show>
        <Show when={actions().remove}>
          <button
            type="button"
            class="btn"
            onClick={(e) =>
              askFrom(e, {
                title: 'Remove from this device?',
                body: 'Remove this post from this device? Nothing on your server is deleted: any parts that were posted stay posted, and any reply or quote settings saved for it stay.',
                cta: 'Remove',
                run: () => removeOutboxEntryFromDevice(seen()),
              })
            }
          >
            Remove from this device
          </button>
        </Show>
      </div>
      <Dialog open={!!ask()} onClose={() => setAsk(undefined)} title={ask()?.title ?? ''} description={ask()?.body}>
        <div class="dialog-actions">
          <button type="button" class="btn" onClick={() => setAsk(undefined)}>
            Cancel
          </button>
          <button
            type="button"
            class="btn danger"
            onClick={() => {
              const a = ask()
              setAsk(undefined)
              if (a) void a.run().finally(refocus)
            }}
          >
            {ask()?.cta}
          </button>
        </div>
      </Dialog>
    </div>
  )
}

/** The Unsent list; nothing at all when it's empty unless `showEmpty`. */
export function UnsentList(props: {did: string; showEmpty?: boolean}) {
  const views = useUnsent(() => props.did)
  createEffect(() => void outboxNextUse(props.did))
  return (
    <Show when={views().length > 0} fallback={props.showEmpty ? <p class="muted">Nothing unsent. Kryphocron posts that don’t get posted wait here.</p> : null}>
      <p class="muted setting-desc">Kryphocron posts that weren’t posted, or were only partly posted. They’re kept only on this device.</p>
      <ul class="unsent-list" aria-label="Unsent posts">
        <For each={views()}>{(v) => <UnsentRow view={v} did={props.did} />}</For>
      </ul>
    </Show>
  )
}

/**
 * A kryphocron post of yours that is still sending or failed
 * PendingPostStatus: in place of its action row, "Posting..." with Reply, or
 * its failed state and buttons. `undefined` once it is written (or for any
 * other post), so the usual row shows.
 */
export function usePendingStatus(uri: () => string, did: string) {
  const stores = useTick(subscribePrivateStores)
  const outbox = useTick(subscribeOutbox)
  return () => {
    stores()
    const entry = getPendingPost(uri(), did)
    if (!entry) return undefined
    const phase = pendingPhase(entry)
    if (phase === 'written') return undefined
    outbox()
    return {phase, view: phase === 'failed' ? outboxViewForUri(did, uri(), new Set()) : undefined}
  }
}

export function PendingStatus(props: {status: {phase: string; view?: OutboxView}; did: string; onReply: () => void}) {
  return (
    <div class="pending-status" role="group" aria-label="Post status">
      <Show
        when={props.status.phase === 'sending'}
        fallback={
          <Show when={props.status.view} fallback={<p class="muted unsent-note">{undecidedText()}</p>}>
            {(v) => <OutboxActions view={v()} did={props.did} />}
          </Show>
        }
      >
        <p class="muted unsent-note" role="status">
          {sendingText()}
        </p>
        <button type="button" class="btn" onClick={() => props.onReply()}>
          Reply
        </button>
      </Show>
    </div>
  )
}
