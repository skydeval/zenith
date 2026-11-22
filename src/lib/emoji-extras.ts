/*
 * Horizon's own sections in the emoji picker: Favorites (emoji you pin, kept
 * on this device) and Pride. Unicode has two pride flags (rainbow and
 * trans); the rest of Pride is hearts in each flag's colours, which post as
 * ordinary emoji everyone sees.
 */
export const PRIDE: Array<{text: string; name: string}> = [
  {text: '🏳️‍🌈', name: 'Rainbow flag'},
  {text: '🏳️‍⚧️', name: 'Transgender flag'},
  {text: '🩵🩷🤍🩷🩵', name: 'Trans hearts'},
  {text: '❤️🧡💛💚💙💜', name: 'Rainbow hearts'},
  {text: '🩷💜💙', name: 'Bisexual hearts'},
  {text: '🧡🤍🩷', name: 'Lesbian hearts'},
  {text: '💛🤍💜🖤', name: 'Nonbinary hearts'},
  {text: '🖤🩶🤍💜', name: 'Asexual hearts'},
  {text: '🖤🩶🤍💚', name: 'Aromantic hearts'},
  {text: '🩷💛🩵', name: 'Pansexual hearts'},
  {text: '💚🤍💙', name: 'Gay men hearts'},
  {text: '🖤🤍💜', name: 'Demisexual hearts'},
  {text: '💛💜', name: 'Intersex hearts'},
  {text: '🩷🤍💜🖤💙', name: 'Genderfluid hearts'},
]

const FAV_KEY = 'horizon-solid:emoji-favorites'

export function favoriteEmoji(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(FAV_KEY) ?? '[]') as unknown
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

/** Pin or unpin an emoji (or a run of them); pinned ones are listed in the order they were pinned. */
export function toggleFavoriteEmoji(text: string): boolean {
  const list = favoriteEmoji()
  const on = !list.includes(text)
  const next = on ? [...list, text] : list.filter((x) => x !== text)
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(next))
  } catch {
    /* Storage blocked: lasts until the picker closes. */
  }
  return on
}

/* The picker draws custom entries as pictures: this draws the emoji text itself, with the device's own emoji font. */
export function emojiPicture(text: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.max(1, [...text].length) * 24} 28"><text x="50%" y="22" font-size="22" text-anchor="middle">${text}</text></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
