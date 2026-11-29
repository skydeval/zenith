import {createSignal, createUniqueId, onMount, Show} from 'solid-js'

import {type HiddenStatus, STATUS_DEFAULT_MINUTES} from '#/horizon/umbrae/profile'

import {showError, showMessage} from '../state/interactions'
import {clearMyStatus, loadMyStatus, myStatus, setMyStatus, statusEnds} from '../state/umbrae-status'

/*
 * Umbrae live status (v0.10.6): your own, set and cleared in Edit profile's
 * Umbrae tab; and anyone's, shown on their Umbrae profile while it's current.
 */

const DURATIONS = [
  {minutes: 30, label: '30 minutes'},
  {minutes: 60, label: '1 hour'},
  {minutes: 120, label: '2 hours'},
  {minutes: 240, label: '4 hours'},
] as const

const time = (d: Date) => d.toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'})
const hostOf = (uri: string) => {
  try {
    return new URL(uri).hostname.replace(/^www\./, '')
  } catch {
    return uri
  }
}

/** "Live" with its link, on an Umbrae profile. */
export function LiveStatus(props: {status: HiddenStatus}) {
  const link = () => props.status.external
  return (
    <p class="umbrae-live">
      <span class="umbrae-live-dot" aria-hidden="true" />
      <span class="umbrae-live-label">Live</span>
      <Show when={link()}>
        {(l) => (
          <a href={l().uri} target="_blank" rel="noopener noreferrer nofollow">
            {l().title || hostOf(l().uri)}
            <span class="sr">, opens in a new tab</span>
          </a>
        )}
      </Show>
      <span class="muted"> · until {time(statusEnds(props.status, STATUS_DEFAULT_MINUTES))}</span>
    </p>
  )
}

/** Edit profile → Umbrae: set or clear your live status. */
export function UmbraeStatusEditor() {
  const id = createUniqueId()
  const [url, setUrl] = createSignal('')
  const [minutes, setMinutes] = createSignal(60)
  const [busy, setBusy] = createSignal(false)
  onMount(() => void loadMyStatus().catch(() => {}))
  const valid = () => /^https:\/\/[^\s]+\.[^\s]+/.test(url().trim())
  const go = async (e: Event) => {
    e.preventDefault()
    if (busy() || !valid()) return
    setBusy(true)
    try {
      const uri = url().trim()
      await setMyStatus({uri, title: hostOf(uri)}, minutes())
      setUrl('')
      showMessage('You’re live on your Umbrae profile')
    } catch (err) {
      showError(err instanceof Error ? err.message : 'The status couldn’t be set.')
    } finally {
      setBusy(false)
    }
  }
  const end = async () => {
    setBusy(true)
    try {
      await clearMyStatus()
      showMessage('Status cleared')
    } catch (err) {
      showError(err instanceof Error ? err.message : 'The status couldn’t be cleared.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section class="pad umbrae-status-editor" aria-labelledby={`${id}-t`}>
      <h3 id={`${id}-t`}>Live status</h3>
      <p class="muted">A link to where you’re live, shown on your Umbrae profile for a while. Only the people who see that profile see it.</p>
      <Show
        when={myStatus()}
        fallback={
          <form onSubmit={(e) => void go(e)}>
            <label for={`${id}-url`} class="field-label">
              Link
            </label>
            <input id={`${id}-url`} class="input" type="url" inputmode="url" placeholder="https://" value={url()} onInput={(e) => setUrl(e.currentTarget.value)} />
            <label for={`${id}-for`} class="field-label">
              Show it for
            </label>
            <select id={`${id}-for`} class="input" value={minutes()} onChange={(e) => setMinutes(Number(e.currentTarget.value))}>
              {DURATIONS.map((d) => (
                <option value={d.minutes}>{d.label}</option>
              ))}
            </select>
            <div class="dialog-actions">
              <button type="submit" class="btn primary" aria-disabled={busy() || !valid()} aria-busy={busy()}>
                Go live
              </button>
            </div>
          </form>
        }
      >
        {(s) => (
          <>
            <LiveStatus status={s()} />
            <div class="dialog-actions">
              <button type="button" class="btn" aria-busy={busy()} onClick={() => void end()}>
                End status
              </button>
            </div>
          </>
        )}
      </Show>
    </section>
  )
}
