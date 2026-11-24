import {A} from '@solidjs/router'
import {createSignal, Show} from 'solid-js'

import {quietLoad} from '../lib/quiet-load'
import {displayName, profilePath} from '../lib/paths'
import {useApp} from '../state/api-context'
import {Avatar} from './Avatar'
import {Dialog} from './Dialog'

/*
 * What a label means and who gave it, as the shared code shows on pressing one:
 * the label, its labeler's own explanation, and the labeler (a link to its
 * profile, where its other labels and subscribing are), or "the author"
 * for a label an account put on itself. One box for the whole app.
 */
export type LabelInfoSubject = {name: string; src: string; desc?: string; subject?: string}

const [shown, setShown] = createSignal<LabelInfoSubject>()

export function openLabelInfo(l: LabelInfoSubject) {
  setShown(l)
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
  return (
    <Dialog open={!!shown()} onClose={close} title={shown() ? `Label: ${shown()!.name}` : 'Label'}>
      <Show when={shown()}>
        {(l) => (
          <>
            <Show when={l().desc}>{(d) => <p class="label-info-desc">{d()}</p>}</Show>
            <Show
              when={!self()}
              fallback={<p class="muted">This label was applied by the account itself.</p>}
            >
              <p class="muted label-info-by-title">Applied by</p>
              <Show
                when={labeler()?.did === l().src && labeler()}
                fallback={
                  <p class="label-info-by">
                    <span class="handle">{l().src}</span>
                  </p>
                }
              >
                {(p) => (
                  <A href={profilePath(p().handle)} class="label-info-by" onClick={close}>
                    <Avatar profile={p()} size={36} noCard />
                    <span class="label-info-who">
                      <b>{displayName(p())}</b>
                      <span class="handle">@{p().handle}</span>
                    </span>
                  </A>
                )}
              </Show>
            </Show>
            <div class="dialog-actions">
              <button type="button" class="btn primary" onClick={close}>
                Close
              </button>
            </div>
          </>
        )}
      </Show>
    </Dialog>
  )
}
