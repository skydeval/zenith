import {createEffect, createUniqueId, type JSX, onCleanup} from 'solid-js'

/*
 * A modal dialog on the native <dialog>: focus moves in and is trapped,
 * Escape closes it, and focus returns to what opened it.
 */
export function Dialog(props: {open: boolean; onClose: () => void; title: string; children: JSX.Element; description?: string}) {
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
      aria-labelledby={titleId}
      aria-describedby={props.description ? descId : undefined}
      onClose={() => props.onClose()}
      onClick={(e) => {
        /* A click on the backdrop (the dialog element itself) closes it. */
        if (e.target === el) props.onClose()
      }}
    >
      <div class="dialog-body">
        <h2 id={titleId}>{props.title}</h2>
        {props.description ? (
          <p id={descId} class="muted">
            {props.description}
          </p>
        ) : null}
        {props.children}
      </div>
    </dialog>
  )
}
