/*
 * What this device keeps (settings, columns, accounts, the player's place)
 * is stored under `zenith:` keys. Values kept under the older prefix are
 * moved across once, before anything reads them, so nothing is lost.
 * Imported first, ahead of the app.
 */
const OLD_PREFIX = atob('aG9yaXpvbi1zb2xpZDo=')

function moveOldKeys() {
  let store: Storage
  try {
    store = localStorage
  } catch {
    return
  }
  try {
    const old: string[] = []
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i)
      if (k?.startsWith(OLD_PREFIX)) old.push(k)
    }
    for (const k of old) {
      const next = `zenith:${k.slice(OLD_PREFIX.length)}`
      const value = store.getItem(k)
      /* What's already under the new key is newer: it stays. */
      if (value !== null && store.getItem(next) === null) store.setItem(next, value)
      store.removeItem(k)
    }
  } catch {
    /* Storage full or blocked: tried again next start. */
  }
}

moveOldKeys()
