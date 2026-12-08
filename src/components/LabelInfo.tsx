import {A} from '@solidjs/router'
import {createSignal, Show} from 'solid-js'

import {isMemberLabelerId} from '#/horizon/member-labelers/ids'
import {getMemberLabelers} from '#/horizon/member-labelers/store'

import {knownLabelerHandle, rememberLabelerHandle} from '../horizon/moderation'
import type {CoverCause} from '../lib/moderation'
import {profilePath} from '../lib/paths'
import {useApp} from '../state/api-context'
import {Dialog} from './Dialog'
import {InfoIcon} from './Icons'
import {umbraeAvailable} from '../horizon/umbrae'
import {exempt, subjectAccountOf} from '../state/umbrae-exemptions'
import {showError, showMessage} from '../state/interactions'
import {getCurrentClients} from '#/horizon/routing/current-clients'
import {createDirectReport, DirectReportError} from '#/horizon/member-labelers/reports'
import {hiddenReportRef} from '#/horizon/umbrae/report'
import {com} from '../lexicons'
import {isHidden} from '../lib/paths'

/*
 * What a label means and who gave it: the label's
 * name, its labeler's own explanation, a note when it's on the whole
 * account, and along the bottom its source (a link to the labeler's
 * profile) or "applied by the author" for a label an account gave itself.
 * One box for the whole app.
 */
export type LabelInfoSubject = {name: string; src: string; desc?: string; account?: boolean; exp?: string; subject?: string; val?: string; uri?: string; cid?: string}

const [shown, setShown] = createSignal<LabelInfoSubject>()

/* Bumped when a looked-up handle lands, so an open box shows it. */
const [found, setFound] = createSignal(0)
const asking = new Map<string, Promise<void>>()
let lookUp: ((did: string) => Promise<{handle?: string} | undefined>) | undefined

/**
 * Find a labeler's handle ahead of time (a label hovered or focused), so its
 * box opens already naming it. Subscribed labelers are known from sign-in;
 * others are asked once and remembered.
 */
export function warmLabeler(did: string | undefined) {
  if (!did || knownLabelerHandle(did) || asking.has(did) || !lookUp) return
  asking.set(
    did,
    lookUp(did)
      .then((p) => {
        if (p?.handle) {
          rememberLabelerHandle(did, p.handle)
          setFound((n) => n + 1)
        }
      })
      .catch(() => {})
      .finally(() => asking.delete(did)),
  )
}

export function openLabelInfo(l: LabelInfoSubject) {
  warmLabeler(l.subject === l.src ? undefined : l.src)
  setShown(l)
}

/* "Expires 3 Dec 2026", or undefined for a date that won't read. */
export function expiresText(exp: string | undefined): string | undefined {
  if (!exp) return undefined
  const d = new Date(exp)
  if (Number.isNaN(d.getTime())) return undefined
  return `Expires ${d.toLocaleDateString(undefined, {day: 'numeric', month: 'short', year: 'numeric'})}`
}

export function LabelInfoHost() {
  const {api} = useApp()
  const close = () => setShown(undefined)
  const self = () => {
    const l = shown()
    return !!l && !!l.subject && l.subject === l.src
  }
  lookUp = (did) => api.profile(did)
  /* The labeler's handle; until a first look-up lands, nothing (never the DID). */
  const source = () => {
    found()
    const l = shown()
    return l ? knownLabelerHandle(l.src) : undefined
  }
  const footer = () => {
    const l = shown()
    if (!l) return undefined
    return (
      <div class="label-info-foot">
        <Show
          when={!self()}
          fallback={<span>This label was applied by the author.</span>}
        >
          <span class="label-info-source">
            Source:{' '}
            <Show when={source()} fallback={<span class="sr">loading</span>}>
              {(h) => (
                <A href={profilePath(h())} onClick={close}>
                  @{h()}
                </A>
              )}
            </Show>
          </span>
        </Show>
        <Show when={expiresText(l.exp)}>{(t) => <span class="label-info-exp">{t()}</span>}</Show>
      </div>
    )
  }
  return (
    <Dialog open={!!shown()} onClose={close} title={shown()?.name ?? 'Label'} closeX footer={footer()}>
      <Show when={shown()}>
        {(l) => (
          <>
            <Show when={l().desc}>{(d) => <p class="label-info-desc">{d()}</p>}</Show>
            <Show when={l().account}>
              <p class="label-info-note">
                <InfoIcon />
                <span>This label was applied to the entire user account and will appear on all posts.</span>
              </p>
            </Show>
            <LabelAppeal label={l()} sourceName={source() ? `@${source()}` : 'this labeler'} onDone={close} />
            <LabelExemptionButtons label={l()} sourceName={source() ? `@${source()}` : 'this labeler'} onDone={close} />
          </>
        )}
      </Show>
    </Dialog>
  )
}

/* The standard report call's limit for its reason (com.atproto.moderation.createReport: 2,000 graphemes). */
const MAX_APPEAL = 2000
const APPEAL_REASON = 'com.atproto.moderation.defs#reasonAppeal'

/**
 * Appeal a label on your own account or one of your own posts: a report to
 * the labeler that gave it, with the appeal reason and why you think it was
 * applied in error. Not for a label you gave yourself.
 */
function LabelAppeal(props: {label: LabelInfoSubject; sourceName: string; onDone: () => void}) {
  const {bridge} = useApp()
  const [open, setOpen] = createSignal(false)
  const [text, setText] = createSignal('')
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal<string>()
  const me = () => getCurrentClients()?.did ?? bridge.clients.did
  const offered = () => {
    const l = props.label
    const uri = l.uri ?? ''
    const owner = uri.startsWith('did:') ? uri : (/^at:\/\/(did:[^/]+)/.exec(uri)?.[1] ?? l.subject)
    return !!me() && !!uri && owner === me() && l.subject === me() && l.src !== me()
  }
  /* The account, or the record with its version; undefined when the record's version isn't known. */
  const subject = () => {
    const uri = props.label.uri ?? ''
    if (uri.startsWith('did:')) return {$type: 'com.atproto.admin.defs#repoRef', did: uri}
    return props.label.cid ? {$type: 'com.atproto.repo.strongRef', uri, cid: props.label.cid} : undefined
  }
  let field: HTMLTextAreaElement | undefined
  const start = () => {
    setOpen(true)
    queueMicrotask(() => field?.focus())
  }
  const send = async (e: Event) => {
    e.preventDefault()
    if (busy()) return
    const l = props.label
    const subj = subject()
    const reason = text().trim()
    if (!subj) return setError('This label couldn’t be appealed from here. Reload and try again.')
    if (!reason) return setError('Please say why you think this label was applied in error.')
    setError(undefined)
    setBusy(true)
    try {
      const c = bridge.clients
      const uri = l.uri ?? ''
      if (isHidden(uri) && l.cid) {
        /* An Umbrae post goes straight to the labeler, never through your PDS. */
        await createDirectReport(c.pdsClient, {labeler: l.src, subject: hiddenReportRef(uri, l.cid) as never, reasonType: APPEAL_REASON, reason})
      } else if (isMemberLabelerId(l.src)) {
        await createDirectReport(c.pdsClient, {labeler: l.src, subject: subj as never, reasonType: APPEAL_REASON, reason})
      } else if (import.meta.env.DEV) {
        console.info('Appealing a label (dry run)', {labeler: l.src, reasonType: APPEAL_REASON, reason, subject: subj})
      } else {
        await c.appviewClient.call(com.atproto.moderation.createReport, {reasonType: APPEAL_REASON, reason, subject: subj} as never, {
          service: `${l.src}#atproto_labeler`,
          validateResponse: false,
          strictResponseProcessing: false,
        } as never)
      }
      showMessage(`Your appeal was sent${import.meta.env.DEV ? ' (dry run in this development build)' : ''}`)
      props.onDone()
    } catch (err) {
      if (err instanceof DirectReportError) setError(err.retryable ? 'The labeler couldn’t be reached just now. Please try again in a moment.' : 'The labeler couldn’t take this appeal.')
      else setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Show when={offered()}>
      <Show
        when={open()}
        fallback={
          <div class="label-appeal-row">
            <p class="muted">You may appeal this label if you feel it was placed in error.</p>
            <button type="button" class="btn" onClick={start}>
              Appeal
            </button>
          </div>
        }
      >
        <form class="label-appeal" onSubmit={(e) => void send(e)}>
          <label for="label-appeal-text">Why do you think {props.sourceName} applied this label in error?</label>
          <textarea
            id="label-appeal-text"
            ref={field}
            rows={4}
            maxLength={MAX_APPEAL}
            value={text()}
            onInput={(e) => setText(e.currentTarget.value)}
            aria-invalid={error() ? true : undefined}
            aria-describedby={error() ? 'label-appeal-error' : undefined}
          />
          <Show when={error()}>
            <p id="label-appeal-error" class="setting-error-inline" role="alert">
              {error()}
            </p>
          </Show>
          <div class="label-appeal-actions">
            <button type="button" class="btn" disabled={busy()} onClick={() => (setOpen(false), setError(undefined))}>
              Cancel
            </button>
            <button type="submit" class="btn primary" aria-busy={busy()} disabled={busy()}>
              {busy() ? 'Sending…' : 'Send appeal'}
            </button>
          </div>
        </form>
      </Show>
    </Show>
  )
}

/**
 * Umbrae: ignore this label, or every label from its labeler, on this one
 * account, for you alone. Saved in your Only me group;
 * undone from the account's profile menu. Not for your own account, nor a
 * label an account gave itself.
 */
function LabelExemptionButtons(props: {label: LabelInfoSubject; sourceName: string; onDone: () => void}) {
  const [busy, setBusy] = createSignal(false)
  const subject = () => subjectAccountOf(props.label.uri ?? '') ?? props.label.subject
  const offered = () => {
    const s = subject()
    return umbraeAvailable() && !!s && s !== getCurrentClients()?.did && props.label.src !== s
  }
  const run = async (kind: Parameters<typeof exempt>[1]) => {
    const s = subject()
    if (busy() || !s) return
    setBusy(true)
    try {
      await exempt(s, kind)
      showMessage('You won’t see this applied to this account.')
      props.onDone()
    } catch (e) {
      showError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Show when={offered()}>
      <div class="label-exempt" role="group" aria-labelledby="label-exempt-note">
        <p id="label-exempt-note" class="muted">
          Ignore this for this account only. Only you see the difference.
        </p>
        <Show when={props.label.val}>
          {(val) => (
            <button type="button" class="btn" aria-busy={busy()} disabled={busy()} onClick={() => void run({kind: 'label', labeler: props.label.src, val: val()})}>
              Ignore this label for this account
            </button>
          )}
        </Show>
        <button type="button" class="btn" aria-busy={busy()} disabled={busy()} onClick={() => void run({kind: 'labeler', labeler: props.label.src})}>
          Ignore all labels from {props.sourceName} for this account
        </button>
      </div>
    </Show>
  )
}

/*
 * Who covered a post or its media, in words: "labeled by the author",
 * "labeled by @labeler" (looked up if not yet known; a member labeler by its
 * name), or nothing more for something of your own (a muted word).
 * Reactive: a handle that lands updates the text.
 */
function labelerName(did: string | undefined): string {
  if (!did) return 'a labeler'
  found()
  if (isMemberLabelerId(did)) {
    const m = (getMemberLabelers() as unknown as Array<{id: string; name: string}>).find((l) => l.id === did)
    return m?.name ?? 'a labeler'
  }
  const h = knownLabelerHandle(did)
  if (h && h !== 'handle.invalid') return `@${h}`
  warmLabeler(did)
  return 'a labeler'
}

export function coverCauseText(c: CoverCause): string {
  if (c.by === 'author') return `${c.name}, labeled by the author`
  if (c.by === 'labeler') return `${c.name}, labeled by ${labelerName(c.src)}`
  return c.name
}

/** "Media hidden: Porn, labeled by @labeler" (or several, separated). Falls back to the bare reasons. */
export function coverText(lead: string, by: CoverCause[] | undefined, reasons?: string[]): string {
  if (by?.length) return `${lead}: ${by.map(coverCauseText).join('; ')}`
  return reasons?.length ? `${lead}: ${reasons.join(', ')}` : lead
}
