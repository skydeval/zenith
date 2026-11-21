import {createMemo, For, type JSX} from 'solid-js'

import {uniqueKeys} from '../lib/keep-same'

/*
 * A list whose rows belong to keys rather than to objects: when the list is
 * read again and an item comes back as a new object, its row stays and just
 * shows the new item, so nothing flashes or loses its place (a playing
 * video, an open menu). Rows only come and go when their key does.
 */
export function KeyedFor<T>(props: {each: readonly T[]; by: (t: T) => string; children: (item: () => T) => JSX.Element}) {
  const keys = createMemo(() => uniqueKeys(props.each, props.by), undefined, {
    equals: (a, b) => a.length === b.length && a.every((k, i) => k === b[i]),
  })
  const byKey = createMemo(() => {
    const ks = uniqueKeys(props.each, props.by)
    return new Map(ks.map((k, i) => [k, props.each[i]!]))
  })
  return (
    <For each={keys()}>
      {(k) => {
        let last = byKey().get(k)!
        return props.children(() => (last = byKey().get(k) ?? last))
      }}
    </For>
  )
}
