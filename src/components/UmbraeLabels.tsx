import {createSignal, createUniqueId, For} from 'solid-js'

import {showError, showMessage} from '../state/interactions'
import {ownHiddenProfile, setUmbraeProfileExtras} from '../state/umbrae-social'

/*
 * Edit profile → Umbrae: your Umbrae profile's own content labels (v0.10.3),
 * as the public profile's self-labels. Each saves as it's switched.
 */

const LABELS = [
  {val: 'sexual', label: 'Suggestive'},
  {val: 'nudity', label: 'Nudity'},
  {val: 'porn', label: 'Adult'},
  {val: 'graphic-media', label: 'Graphic media'},
] as const

function current(): string[] {
  const values = (ownHiddenProfile()?.labels as {values?: {val?: unknown}[]} | undefined)?.values
  return Array.isArray(values) ? values.flatMap((l) => (typeof l?.val === 'string' ? [l.val] : [])) : []
}

export function UmbraeLabelsEditor() {
  const id = createUniqueId()
  const [busy, setBusy] = createSignal(false)
  const toggle = async (val: string, on: boolean) => {
    if (busy()) return
    setBusy(true)
    const rest = current().filter((v) => v !== val)
    try {
      await setUmbraeProfileExtras({labels: on ? [...rest, val] : rest.length ? rest : null})
      showMessage('Labels saved')
    } catch (err) {
      showError(err instanceof Error ? err.message : 'The labels couldn’t be saved.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <fieldset class="pad umbrae-labels-editor" aria-describedby={`${id}-d`} aria-busy={busy()}>
      <legend>
        <h3>Content labels</h3>
      </legend>
      <p id={`${id}-d`} class="muted">
        Labels for your Umbrae profile, as the ones on your public profile. Apps cover or hide labeled profiles as each reader has chosen.
      </p>
      <For each={LABELS}>
        {(l) => (
          <label class="check-row">
            <input type="checkbox" checked={current().includes(l.val)} disabled={busy()} onChange={(e) => void toggle(l.val, e.currentTarget.checked)} />
            {l.label}
          </label>
        )}
      </For>
    </fieldset>
  )
}
