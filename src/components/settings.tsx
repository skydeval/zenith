import {A} from '@solidjs/router'
import {createUniqueId, For, onMount, Show, type JSX} from 'solid-js'
import {setScreenTitle} from '../state/titles'

/*
 * The building blocks every settings page uses. Native radios and
 * checkboxes, so keyboard, screen readers and focus all work as the
 * platform does; descriptions are tied to their control.
 */

/** A settings page: back link to its parent, the title, and its groups. */
/** `plain`: no back link or visible heading (its column already has the title); screen readers still get the heading. */
export function SettingsPage(props: {title: string; back?: {href: string; label: string}; plain?: boolean; children: JSX.Element}) {
  const id = createUniqueId()
  onMount(() => {
    setScreenTitle(props.title)
  })
  return (
    <section aria-labelledby={id} class="settings">
      <Show
        when={!props.plain}
        fallback={
          <h1 id={id} class="sr">
            {props.title}
          </h1>
        }
      >
        <div class="screen-head">
          <A href={props.back?.href ?? '/settings'} class="back-link">
            <span aria-hidden="true">←</span> {props.back?.label ?? 'Settings'}
          </A>
          <h1 id={id}>{props.title}</h1>
        </div>
      </Show>
      {props.children}
    </section>
  )
}

/** `descriptionId`, `titleId`: ids for the description and heading, so a control inside can point to them. */
export function Group(props: {title: string; children: JSX.Element; description?: string; descriptionId?: string; titleId?: string}) {
  const fallback = createUniqueId()
  const id = props.titleId ?? fallback
  return (
    <section class="settings-group" aria-labelledby={id}>
      <h2 id={id}>{props.title}</h2>
      <Show when={props.description}>
        <p id={props.descriptionId} class="muted setting-desc">
          {props.description}
        </p>
      </Show>
      {props.children}
    </section>
  )
}

export function Choice<T extends string>(props: {
  legend: string
  name: string
  value: T | undefined
  options: Array<{value: T; label: string}>
  onChange: (v: T) => void
  description?: string
  disabled?: boolean
  /** One option per line, for longer labels. */
  stacked?: boolean
  /** Ids of more text that explains this choice (a reason it's locked, say). */
  describedBy?: string
  /**
   * The id of a heading that already says what the legend says: the group is
   * named by it, and the legend (still shown) isn't read a second time.
   */
  labelledBy?: string
}) {
  const descId = createUniqueId()
  const described = () => [props.description ? descId : undefined, props.describedBy].filter(Boolean).join(' ') || undefined
  return (
    <fieldset class="setting-choice" disabled={props.disabled} aria-labelledby={props.labelledBy} aria-describedby={described()}>
      <legend aria-hidden={props.labelledBy ? 'true' : undefined}>{props.legend}</legend>
      <Show when={props.description}>
        <p id={descId} class="muted setting-desc">
          {props.description}
        </p>
      </Show>
      <div class={props.stacked ? 'seg seg-stacked' : 'seg'}>
        <For each={props.options}>
          {(o) => (
            <label class="seg-opt">
              <input type="radio" name={props.name} value={o.value} checked={props.value === o.value} onChange={() => props.onChange(o.value)} />
              <span>{o.label}</span>
            </label>
          )}
        </For>
      </div>
    </fieldset>
  )
}

export function Toggle(props: {
  id?: string
  label: string
  checked: boolean
  onChange: (v: boolean) => void
  description?: string
  disabled?: boolean
  /** Saving: looks unavailable and ignores presses, but keeps focus (aria-disabled, not disabled). */
  busy?: boolean
  /** Ids of more text that explains this switch (a reason it's locked, say). */
  describedBy?: string
}) {
  const fallback = createUniqueId()
  const id = () => props.id ?? fallback
  const descId = createUniqueId()
  /*
   * A row: the name (and what it does, under it) on the left, a switch on
   * the right. The switch is a native checkbox with the switch role, so it
   * keys and reads as one; the whole row toggles it.
   */
  let input: HTMLInputElement | undefined
  return (
    <div
      class="setting-toggle"
      classList={{disabled: !!props.disabled || !!props.busy}}
      onClick={(e) => {
        /* A press anywhere on the row, outside the label and switch themselves. */
        if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('setting-desc')) input?.click()
      }}
    >
      <label for={id()} class="setting-toggle-label">
        {props.label}
      </label>
      <input
        ref={input}
        id={id()}
        type="checkbox"
        role="switch"
        class="switch"
        checked={props.checked}
        disabled={props.disabled}
        aria-disabled={props.busy ? 'true' : undefined}
        aria-describedby={[props.description ? descId : undefined, props.describedBy].filter(Boolean).join(' ') || undefined}
        onClick={(e) => {
          /* Busy: the press doesn't flip it, so it stays as saved. */
          if (props.busy) e.preventDefault()
        }}
        onChange={(e) => props.onChange(e.currentTarget.checked)}
      />
      <Show when={props.description}>
        <p id={descId} class="muted setting-desc">
          {props.description}
        </p>
      </Show>
    </div>
  )
}

export type LinkRowDef = {href: string; label: string; detail?: string}

/** A list of links to other settings pages. */
export function LinkRows(props: {label: string; rows: LinkRowDef[]}) {
  return (
    <nav aria-label={props.label}>
      <ul class="settings-rows">
        <For each={props.rows}>
          {(r) => (
            <li>
              <A href={r.href} class="settings-row">
                <span class="settings-row-label">{r.label}</span>
                <Show when={r.detail}>
                  <span class="settings-row-detail">{r.detail}</span>
                </Show>
              </A>
            </li>
          )}
        </For>
      </ul>
    </nav>
  )
}

/** A save failure or a load in progress for account-backed pages. */
export function PrefsStatus(props: {loading: boolean; error?: string}) {
  return (
    <>
      <Show when={props.loading}>
        <p class="muted pad" role="status">
          Loading your account’s preferences…
        </p>
      </Show>
      <Show when={props.error}>
        <p class="setting-error" role="alert">
          {props.error}
        </p>
      </Show>
    </>
  )
}
