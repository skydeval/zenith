import {createEffect, createSignal, on, onCleanup} from 'solid-js'

/*
 * A small extra read that fills in when it arrives (pronouns, fronters, an
 * audience name), and never holds up the page around it. createResource
 * would hand its wait to the nearest Suspense, so a new row arriving in a
 * list would swap the whole list for "Loading…" until its extras came in.
 *
 * `source` undefined (or false or null): nothing to read. A failed read
 * reads as undefined.
 */
export function quietLoad<S, T>(source: () => S | undefined | null | false, read: (s: S) => Promise<T>): () => T | undefined {
  const [value, setValue] = createSignal<T>()
  createEffect(
    on(source, (s) => {
      if (s === undefined || s === null || s === false) {
        setValue(undefined)
        return
      }
      let live = true
      onCleanup(() => (live = false))
      read(s).then(
        (v) => live && setValue(() => v),
        () => live && setValue(undefined),
      )
    }),
  )
  return value
}
