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

/*
 * What a label means and who gave it, laid out: the label's
 * name, its labeler's own explanation, a note when it's on the whole
 * account, and along the bottom its source (a link to the labeler's
 * profile) or "applied by the author" for a label an account gave itself.
 * One box for the whole app.
 */
export type LabelInfoSubject = {name: string; src: string; desc?: string; account?: boolean; exp?: string; subject?: string}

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
          </>
        )}
      </Show>
    </Dialog>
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
