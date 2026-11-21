/*
 * the shared web env module reads window.matchMedia when it loads. Tests run
 * in Node without a DOM; give them the one browser API those modules touch
 * at import time.
 */
const g = globalThis as unknown as {window?: unknown; localStorage?: Storage}
if (typeof g.localStorage === 'undefined') {
  const data = new Map<string, string>()
  g.localStorage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size
    },
  } as Storage
}
if (typeof g.window === 'undefined') {
  const mql = {matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}}
  g.window = {matchMedia: () => mql, addEventListener() {}, removeEventListener() {}, location: {origin: 'http://127.0.0.1:5180'}}
}
