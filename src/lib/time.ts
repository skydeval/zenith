import {createRoot, createSignal} from 'solid-js'

/**
 * One shared clock for every relative timestamp. Only the text nodes that read
 * it update when it ticks.
 */
export const now = createRoot(() => {
  const [value, set] = createSignal(Date.now())
  setInterval(() => set(Date.now()), 30_000)
  return value
})

export function ago(iso: string, at: number) {
  const s = Math.max(0, Math.floor((at - Date.parse(iso)) / 1000))
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d`
  return new Date(iso).toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'})
}

export function fullDate(iso: string) {
  return new Date(iso).toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'})
}

const compact = new Intl.NumberFormat(undefined, {notation: 'compact', maximumFractionDigits: 1})
export function count(n: number | undefined) {
  return compact.format(n ?? 0)
}
