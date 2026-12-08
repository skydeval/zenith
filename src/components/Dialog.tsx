import {createEffect, createUniqueId, type JSX, onCleanup} from 'solid-js'

import {CloseIcon} from './Icons'

/*
 * A modal dialog on the native <dialog>: focus moves in and is trapped,
 * Escape closes it, and focus returns to what opened it.
 */
/**
 * `wide`: room for a form (the feedback form). `closeX`: a × in the top
 * corner in place of a Close button. `footer`: a band along the bottom.
 * `sheet`: rises from the bottom of the screen, full width (a phone's share sheet).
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
  sheet?: boolean
}) {
  let el: HTMLDialogElement | undefined
  const titleId = createUniqueId()
  const descId = createUniqueId()
  /* Closes this component makes itself (to make the dialog modal again), not the person's: not passed on. */
  let ownCloses = 0
  createEffect(() => {
    if (!el) return
    if (props.open && !el.open && el.isConnected) el.showModal()
    if (!props.open && el.open) el.close()
  })
  /*
   * A modal dialog whose part of the page is redrawn is taken off the page and
   * put back, and comes back open but no longer modal: no backdrop, drawn
   * among the column's own content. While it should be open, it's made modal
   * again whenever that happens.
   */
  const keepModal = setInterval(() => {
    if (!el || !props.open || !el.isConnected || el.matches(':modal')) return
    /* Focus stays where it was (opening as modal would move it to the first control). */
    const at = document.activeElement as HTMLElement | null
    if (el.open) {
      ownCloses++
      el.close()
    }
    el.showModal()
    if (at && at !== document.body && el.contains(at)) at.focus({preventScroll: true})
  }, 250)
  onCleanup(() => {
    clearInterval(keepModal)
    if (el?.open) el.close()
  })
  return (
    <dialog
      ref={el}
      class="dialog"
      classList={{wide: !!props.wide, sheet: !!props.sheet}}
      aria-labelledby={titleId}
      aria-describedby={props.description ? descId : undefined}
      onClose={() => {
        if (ownCloses > 0) {
          ownCloses--
          return
        }
        props.onClose()
      }}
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
