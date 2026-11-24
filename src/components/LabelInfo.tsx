import {A} from '@solidjs/router'
import {createSignal, Show} from 'solid-js'

import {quietLoad} from '../lib/quiet-load'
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

export function openLabelInfo(l: LabelInfoSubject) {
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
  const labeler = quietLoad(
    () => {
      const l = shown()
      return l && !self() ? l.src : undefined
    },
    (did) => api.profile(did).catch(() => undefined),
  )
  /* The labeler's handle once known; its DID until then. */
  const source = () => {
    const l = shown()
    const p = labeler()
    return l && p?.did === l.src ? p.handle : l?.src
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
            <A href={profilePath(source()!)} onClick={close}>
              {source()!.startsWith('did:') ? source() : `@${source()}`}
            </A>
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
