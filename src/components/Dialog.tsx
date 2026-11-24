import {createEffect, createUniqueId, type JSX, onCleanup} from 'solid-js'

import {CloseIcon} from './Icons'

/*
 * A modal dialog on the native <dialog>: focus moves in and is trapped,
 * Escape closes it, and focus returns to what opened it.
 */
/**
 * `wide`: room for a form (the feedback form). `closeX`: a × in the top
 * corner in place of a Close button. `footer`: a band along the bottom.
 */
export function Dialog(props: {
  open: boolean
  onClose: () => void
  title: string
  children: JSX.Element
  description?: string
  wide?: boolean
  closeX?: boolean
  footer?: JSX.Element
}) {
  let el: HTMLDialogElement | undefined
  const titleId = createUniqueId()
  const descId = createUniqueId()
  createEffect(() => {
    if (!el) return
    if (props.open && !el.open) el.showModal()
    if (!props.open && el.open) el.close()
  })
  onCleanup(() => el?.open && el.close())
  return (
    <dialog
      ref={el}
      class="dialog"
      classList={{wide: !!props.wide}}
      aria-labelledby={titleId}
      aria-describedby={props.description ? descId : undefined}
      onClose={() => props.onClose()}
      onClick={(e) => {
        /* A click on the backdrop (the dialog element itself) closes it. */
        if (e.target === el) props.onClose()
      }}
    >
      <div class="dialog-body">
        <h2 id={titleId} classList={{'dialog-title-x': !!props.closeX}}>
          {props.title}
        </h2>
        {props.closeX ? (
          <button type="button" class="btn icon-btn dialog-x" aria-label="Close" onClick={() => props.onClose()}>
            <CloseIcon />
          </button>
        ) : null}
        {props.description ? (
          <p id={descId} class="muted">
            {props.description}
          </p>
        ) : null}
        {props.children}
      </div>
      {props.footer ? <div class="dialog-footer">{props.footer}</div> : null}
    </dialog>
  )
}
