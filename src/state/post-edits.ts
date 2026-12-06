import {createRoot, createSignal} from 'solid-js'

import type {PostView} from '../types'

/*
 * Edits made here, shown at once on every copy of the post (feeds, threads,
 * quotes) until the AppView's own view of it carries the edit.
 */
type Edit = {record: Record<string, unknown>; cid: string; editedAt: string}

const state = createRoot(() => {
  const [edits, setEdits] = createSignal(new Map<string, Edit>(), {equals: false})
  return {edits, setEdits}
})

export function noteEdit(uri: string, edit: Edit) {
  state.setEdits((m) => (m.set(uri, edit), m))
}

/** The post as edited here, when the view in hand doesn't have that edit yet. */
export function withEdit<T extends PostView>(post: T): T {
  const e = state.edits().get(post.uri)
  if (!e || post.cid === e.cid) return post
  return {...post, record: e.record as T['record'], cid: e.cid, editedAt: (post as {editedAt?: string}).editedAt ?? e.editedAt}
}
