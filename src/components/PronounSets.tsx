import {createSignal, createUniqueId, For, Index, Show} from 'solid-js'

import {editRow, moveRow, newRow, PRONOUN_PRESETS, type PronounLimits, type PronounRow, rowProblem, setsFromRows} from '#/horizon/identity/edit/pronoun-rows'

import {focusAfter, neighbourOf} from '../lib/focus'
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
  let chips: HTMLDivElement | undefined
  const add = (text = '', from?: HTMLElement) => {
    const kept = props.rows.filter((r) => r.text.trim())
    /* A used preset's chip goes: focus the next chip, else the new set's field (WCAG 2.4.3). */
    const next = from ? neighbourOf(from, '.ep-chip') : null
    props.onRows([...kept, newRow(text)])
    if (!text) queueMicrotask(() => document.getElementById(`${id}-p-${kept.length}`)?.focus())
    else focusAfter([next, `#${CSS.escape(`${id}-p-${kept.length}`)}`])
  }
  /* Spoken from a region that's always there (WCAG 4.1.3). */
  const [said, setSaid] = createSignal('')
  const nameOf = (r: PronounRow | undefined, i: number) => r?.text.trim() || `set ${i + 1}`
  /*
   * Moving a set: it's said where it went, and focus follows it to its new
   * row (the same arrow, or the other one once it reaches an end).
   */
  const move = (i: number, by: -1 | 1) => {
    const to = i + by
    if (to < 0 || to >= props.rows.length) return
    const name = nameOf(props.rows[i], i)
    props.onRows(moveRow(props.rows, i, by))
    setSaid(`Moved ${name} to place ${to + 1} of ${props.rows.length}.`)
    const atEnd = by < 0 ? to === 0 : to === props.rows.length - 1
    const dir = atEnd ? (by < 0 ? 'down' : 'up') : by < 0 ? 'up' : 'down'
    focusAfter(`#${CSS.escape(`${id}-${dir}-${to}`)}`)
  }
  /* A removed set's button may go with it (the last row): focus the row now in its place, the one before, else the chips. */
  const remove = (i: number) => {
    setSaid(`Removed ${nameOf(props.rows[i], i)}.`)
    props.onRows(props.rows.filter((_, k) => k !== i))
    focusAfter([`#${CSS.escape(`${id}-rm-${i}`)}`, `#${CSS.escape(`${id}-rm-${i - 1}`)}`, () => chips?.querySelector('.ep-chip')])
  }
  return (
    <>
      <span class="sr" role="status">
        {said()}
      </span>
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
                {/* aria-disabled at the ends, so focus can stay on an arrow as its set arrives there. */}
                <button
                  type="button"
                  id={`${id}-up-${i}`}
                  class="ep-icon-btn"
                  aria-disabled={i === 0}
                  onClick={() => move(i, -1)}
                  aria-label={`Move ${nameOf(row(), i)} up`}
                  title="Move up"
                >
                  <ArrowUpIcon />
                </button>
                <button
                  type="button"
                  id={`${id}-down-${i}`}
                  class="ep-icon-btn"
                  aria-disabled={i === props.rows.length - 1}
                  onClick={() => move(i, 1)}
                  aria-label={`Move ${nameOf(row(), i)} down`}
                  title="Move down"
                >
                  <ArrowDownIcon />
                </button>
                <button type="button" id={`${id}-rm-${i}`} class="ep-icon-btn" onClick={() => remove(i)} aria-label={`Remove ${nameOf(row(), i)}`} title="Remove">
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
        <div ref={chips} class="ep-chips" role="group" aria-label="Add a common set">
          <For each={unused()}>
            {(p) => (
              <button type="button" class="ep-chip" onClick={(e) => add(p, e.currentTarget)}>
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
