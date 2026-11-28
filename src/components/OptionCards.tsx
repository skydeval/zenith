import {For, Show} from 'solid-js'

/*
 * A choice drawn as cards: each option is a native radio underneath (arrow
 * keys and screen readers work as usual), with a title and an optional line
 * under it. The chosen card is marked with a tick as well as its colour.
 */
export function OptionCards<T extends string>(props: {
  legend: string
  name: string
  value: T
  options: Array<{value: T; label: string; detail?: string}>
  onChange: (v: T) => void
}) {
  return (
    <fieldset class="opt-cards">
      <legend class="form-label">{props.legend}</legend>
      <div class="opt-cards-row">
        <For each={props.options}>
          {(o) => (
            <label class="opt-card" classList={{on: props.value === o.value}}>
              <input class="opt-card-input" type="radio" name={props.name} value={o.value} checked={props.value === o.value} onChange={() => props.onChange(o.value)} />
              <span class="opt-card-tick" aria-hidden="true" />
              <span class="opt-card-title">{o.label}</span>
              <Show when={o.detail}>{(d) => <span class="opt-card-detail">{d()}</span>}</Show>
            </label>
          )}
        </For>
      </div>
    </fieldset>
  )
}
