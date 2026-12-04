import {type Lists, type ListsTransport, newer} from './space-music'

/*
 * Your lists kept by this browser, for anyone without a space to keep them
 * in: signed-out visitors (one copy for the browser), and accounts whose
 * server has no spaces or that haven't allowed Umbrae (a copy per account).
 * They last while you keep coming back: a copy nobody has opened or changed
 * for 30 days is dropped. Where the account has a space, lists move there
 * and this copy is cleared (horizon/music-sync.ts).
 */
export const BROWSER_LISTS_TTL_MS = 30 * 24 * 60 * 60_000

const key = (who: string) => `zenith:music-lists:${who || 'guest'}`

type Saved = {savedAt: string; lists: Lists}

function read(who: string, now: number): Lists {
  try {
    const v = JSON.parse(localStorage.getItem(key(who)) ?? 'null') as Saved | null
    if (!v || typeof v.savedAt !== 'string' || !v.lists || typeof v.lists !== 'object') return {}
    if (now - Date.parse(v.savedAt) > BROWSER_LISTS_TTL_MS) {
      localStorage.removeItem(key(who))
      return {}
    }
    return v.lists
  } catch {
    return {}
  }
}

function write(who: string, lists: Lists, now: number) {
  try {
    localStorage.setItem(key(who), JSON.stringify({savedAt: new Date(now).toISOString(), lists} satisfies Saved))
  } catch {
    /* Storage blocked or full: the lists hold for this visit. */
  }
}

/** This browser's copy of `who`'s lists ('' for a signed-out visitor). `now` for tests. */
export function browserListsTransport(who: string, now: () => number = Date.now): ListsTransport & {clear(): void} {
  return {
    async get() {
      const lists = read(who, now())
      /* Opening counts as coming back: the 30 days start again. */
      if (Object.keys(lists).length) write(who, lists, now())
      return lists
    },
    async put(changes) {
      if (!Object.keys(changes).length) return
      const lists = read(who, now())
      for (const [id, entry] of Object.entries(changes)) {
        const kept = newer(lists[id], entry)
        if (kept) lists[id] = kept
      }
      write(who, lists, now())
    },
    clear() {
      try {
        localStorage.removeItem(key(who))
      } catch {
        /* Nothing to clear. */
      }
    },
  }
}
