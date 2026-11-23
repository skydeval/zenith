import {createUniqueId, For, Index, Show} from 'solid-js'

import {editRow, moveRow, newRow, PRONOUN_PRESETS, type PronounLimits, type PronounRow, rowProblem, setsFromRows} from '#/horizon/identity/edit/pronoun-rows'

import {ArrowDownIcon, ArrowUpIcon, TrashIcon} from './Icons'

/*
 * Pronoun sets: one row per set (typed as
 * "she/her"), moved up and down, removed, and the common sets one tap away.
 * Used for the account's pronouns and for each member's.
 */
export function PronounSets(props: {rows: PronounRow[]; onRows: (rows: PronounRow[]) => void; limits: PronounLimits; label: string}) {
  const id = createUniqueId()
  const unused = () => {
    const used = new Set(props.rows.map((r) => r.text.trim().toLowerCase()))
    return PRONOUN_PRESETS.filter((p) => !used.has(p))
  }
  const room = () => setsFromRows(props.rows).length < props.limits.sets
  const add = (text = '') => {
    const kept = props.rows.filter((r) => r.text.trim())
    props.onRows([...kept, newRow(text)])
    if (!text) queueMicrotask(() => document.getElementById(`${id}-p-${kept.length}`)?.focus())
  }
  return (
    <>
      <ol class="ep-sets" aria-label={props.label}>
        <Index each={props.rows}>
          {(row, i) => {
            const problem = () => rowProblem(row(), props.limits)
            return (
              <li class="ep-set">
                <label class="sr" for={`${id}-p-${i}`}>
                  Pronoun set {i + 1}
                </label>
                <input
                  id={`${id}-p-${i}`}
                  class="input"
                  value={row().text}
                  placeholder="e.g. she/her"
                  list={`${id}-presets`}
                  aria-invalid={!!problem()}
                  aria-describedby={problem() ? `${id}-p-${i}-err` : undefined}
                  onInput={(e) => props.onRows(props.rows.map((r, k) => (k === i ? editRow(r, e.currentTarget.value) : r)))}
                />
                <button type="button" class="ep-icon-btn" disabled={i === 0} onClick={() => props.onRows(moveRow(props.rows, i, -1))} aria-label={`Move set ${i + 1} up`} title="Move up">
                  <ArrowUpIcon />
                </button>
                <button type="button" class="ep-icon-btn" disabled={i === props.rows.length - 1} onClick={() => props.onRows(moveRow(props.rows, i, 1))} aria-label={`Move set ${i + 1} down`} title="Move down">
                  <ArrowDownIcon />
                </button>
                <button type="button" class="ep-icon-btn" onClick={() => props.onRows(props.rows.filter((_, k) => k !== i))} aria-label={`Remove set ${i + 1}`} title="Remove">
                  <TrashIcon />
                </button>
                <Show when={problem()}>
                  {(p) => (
                    <span id={`${id}-p-${i}-err`} class="ep-row-error">
                      {p().kind === 'tooManyForms' ? `A set can have up to ${props.limits.forms} forms.` : `“${(p() as {form: string}).form}” is too long.`}
                    </span>
                  )}
                </Show>
              </li>
            )
          }}
        </Index>
      </ol>
      <datalist id={`${id}-presets`}>
        <For each={PRONOUN_PRESETS}>{(p) => <option value={p} />}</For>
      </datalist>
      <Show when={room()} fallback={<p class="ep-help">You can have up to {props.limits.sets} sets.</p>}>
        <div class="ep-chips" role="group" aria-label="Add a common set">
          <For each={unused()}>
            {(p) => (
              <button type="button" class="ep-chip" onClick={() => add(p)}>
                <span aria-hidden="true">+ </span>
                {p}
              </button>
            )}
          </For>
          <button type="button" class="ep-chip ep-chip-own" onClick={() => add()}>
            <span aria-hidden="true">+ </span>Your own…
          </button>
        </div>
      </Show>
    </>
  )
}
