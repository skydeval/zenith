import {createContext, createSignal, createUniqueId, type JSX, Show, useContext} from 'solid-js'

import {focusAfter} from '../lib/focus'

import {NeedsTwoFactor, type OpenSession, openPasswordSession} from '../horizon/password-session'

/*
 * Forms for account dialogs: a step with fields and a pending primary
 * action, a labelled field, and the password step that opens a password
 * session for the dialog (horizon/password-session).
 */
function message(e: unknown) {
  return e instanceof Error ? e.message : String(e)
}

/* The step's error, for its fields to point at (aria-invalid, aria-describedby: WCAG 3.3.1). */
const StepError = createContext<{id: string; error: () => string | undefined}>()

/** One step's form: fields, an error, and a primary action with a pending state. */
export function StepForm(props: {children: JSX.Element; action: string; onSubmit: () => Promise<void>; onCancel: () => void; danger?: boolean}) {
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal<string>()
  const errorId = createUniqueId()
  const submit = async (e: Event) => {
    e.preventDefault()
    if (busy()) return
    setBusy(true)
    setError(undefined)
    try {
      await props.onSubmit()
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form class="dialog-form" onSubmit={submit}>
      <StepError.Provider value={{id: errorId, error}}>{props.children}</StepError.Provider>
      <Show when={error()}>
        <p id={errorId} class="setting-error-inline" role="alert">
          {error()}
        </p>
      </Show>
      <div class="dialog-actions">
        <button type="button" class="btn" onClick={() => props.onCancel()}>
          Cancel
        </button>
        <button type="submit" class="btn" classList={{primary: !props.danger, danger: !!props.danger}} disabled={busy()} aria-busy={busy()}>
          {busy() ? 'Working…' : props.action}
        </button>
      </div>
    </form>
  )
}

/**
 * A labelled field. In a StepForm it points at the step's error while there
 * is one; `invalid` and `describedBy` say so for a field of its own.
 */
export function Field(props: {
  id: string
  label: string
  value: string
  onInput: (v: string) => void
  type?: string
  autocomplete?: string
  invalid?: boolean
  describedBy?: string
  ref?: (el: HTMLInputElement) => void
}) {
  const step = useContext(StepError)
  const stepError = () => (step?.error() ? step.id : undefined)
  const describedBy = () => [props.describedBy, stepError()].filter(Boolean).join(' ') || undefined
  return (
    <>
      <label for={props.id} class="field-label">
        {props.label}
      </label>
      <input
        id={props.id}
        class="input"
        type={props.type ?? 'text'}
        value={props.value}
        autocomplete={props.autocomplete ?? 'off'}
        aria-invalid={props.invalid ?? !!stepError()}
        aria-describedby={describedBy()}
        ref={(el) => props.ref?.(el)}
        onInput={(e) => props.onInput(e.currentTarget.value)}
      />
    </>
  )
}

/** Asks for the password (and a sign-in code if the account uses one), then shows the flow. */
export function Gate(props: {
  open: () => OpenSession | undefined
  onOpen: (s: OpenSession) => void
  onCancel: () => void
  account: {did: string; pdsUrl?: string}
  children: JSX.Element
}) {
  const [password, setPassword] = createSignal('')
  const [code, setCode] = createSignal('')
  const [needsCode, setNeedsCode] = createSignal(false)
  return (
    <Show
      when={props.open()}
      fallback={
        <StepForm
          action="Continue"
          onCancel={props.onCancel}
          onSubmit={async () => {
            try {
              props.onOpen(await openPasswordSession(props.account, {password: password(), authFactorToken: needsCode() ? code() : undefined}))
            } catch (e) {
              if (e instanceof NeedsTwoFactor) {
                setNeedsCode(true)
                /* Straight to the code field that just appeared. */
                focusAfter('#gate-code')
              }
              throw e
            }
          }}
        >
          <p>For your security, enter your account password to continue. It’s used only for this and isn’t kept.</p>
          <Field id="gate-password" label="Password" type="password" value={password()} onInput={setPassword} autocomplete="current-password" />
          <Show when={needsCode()}>
            <Field id="gate-code" label="Sign-in code" value={code()} onInput={setCode} autocomplete="one-time-code" />
          </Show>
        </StepForm>
      }
    >
      {props.children}
    </Show>
  )
}

