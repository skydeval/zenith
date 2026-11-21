import {createResource, createSignal, For, Show} from 'solid-js'

import {formatFronterNames, formatFrontState, formatMemberLabel, formatPronouns, formatSets} from '#/horizon/identity/format'

import {loadIdentity} from '../horizon/identity'
import {useApp} from '../state/api-context'
import {Dialog} from './Dialog'

/*
 * A profile's Horizon identity: the
 * account's pronoun sets (in place of Bluesky's short field), and for a
 * plural system its badge, who is fronting and the member list. Front
 * switching and member editing are the shared code-only for now.
 */
function label(text: unknown): string {
  if (!text) return ''
  if (typeof text === 'string') return text
  const d = text as {message?: string; id?: string}
  return d.message ?? d.id ?? ''
}

export function ProfileIdentity(props: {did: string; blueskyPronouns?: string}) {
  const {bridge} = useApp()
  const [identity] = createResource(
    () => props.did,
    (did) => loadIdentity(bridge.clients.queryClient, did),
  )
  const id = () => (identity.error ? undefined : identity())
  const [members, setMembers] = createSignal(false)
  const pronouns = () => {
    const p = id()?.pronouns
    return p ? formatPronouns(p) : props.blueskyPronouns
  }
  const count = () => {
    const sys = id()?.system
    const listed = id()?.members?.members.length
    if (sys?.memberCount) return `${sys.memberCount} members`
    if (listed) return `${listed}${id()?.members?.partial ? '+' : ''} ${listed === 1 ? 'member' : 'members'}`
    return undefined
  }
  return (
    <div class="profile-identity">
      <Show when={pronouns()}>{(p) => <span class="pronouns">{p()}</span>}</Show>
      <Show when={id()?.system}>
        {(sys) => (
          <>
            <button type="button" class="pill identity-badge" onClick={() => setMembers(true)} aria-haspopup="dialog">
              {[sys().name || 'Plural system', count()].filter(Boolean).join(' · ')}
            </button>
            <Show when={id()?.fronting.length}>
              <p class="fronting">
                Fronting: <b>{formatFronterNames(id()!.fronting.map((f) => formatMemberLabel(f.member)))}</b>
                <Show when={label(formatFrontState(id()?.front?.state))}>{(s) => <span class="muted"> · {s()}</span>}</Show>
              </p>
            </Show>
            <Dialog open={members()} onClose={() => setMembers(false)} title={sys().name || 'Members'} description={sys().description}>
              <Show when={id()?.members?.members.length} fallback={<p class="muted">No members are listed.</p>}>
                <ul class="member-list">
                  <For each={id()!.members!.members}>
                    {(m) => (
                      <li class="member">
                        <span class="member-swatch" style={{background: m.value.color ?? 'var(--line)'}} aria-hidden="true" />
                        <span class="member-name">
                          <b>{formatMemberLabel(m.value)}</b>
                          <Show when={m.value.pronouns.length}>
                            <span class="muted"> · {formatSets(m.value.pronouns)}</span>
                          </Show>
                          <Show when={id()!.fronting.some((f) => f.rkey === m.rkey)}>
                            <span class="pill">Fronting</span>
                          </Show>
                        </span>
                      </li>
                    )}
                  </For>
                </ul>
                <Show when={id()!.members!.partial}>
                  <p class="muted">And more.</p>
                </Show>
              </Show>
              <div class="dialog-actions">
                <button type="button" class="btn" onClick={() => setMembers(false)}>
                  Close
                </button>
              </div>
            </Dialog>
          </>
        )}
      </Show>
    </div>
  )
}
