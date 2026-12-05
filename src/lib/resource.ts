import type {Resource} from 'solid-js'

/**
 * A resource's value without ever waiting for it: what it last had (or
 * nothing yet). Reading a resource that's loading, results() and even
 * .latest before its first answer, hands the wait to the nearest loading
 * screen, which for a search box in a column was the column's own, taking
 * the column (and any dialog in it) away on each letter typed.
 */
export function settled<T>(r: Resource<T[] | undefined>): T[] {
  return r.state === 'ready' || r.state === 'refreshing' ? (r.latest ?? []) : []
}
