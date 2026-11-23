/*
 * Horizon's own section in the emoji picker: Favorites, the emoji you pin,
 * kept on this device.
 */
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
