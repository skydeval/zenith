/*
 * the shared web env module reads window.matchMedia when it loads. Tests run
 * in Node without a DOM; give them the one browser API those modules touch
 * at import time.
 */
const g = globalThis as unknown as {window?: unknown}
if (typeof g.window === 'undefined') {
  const mql = {matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}}
  g.window = {matchMedia: () => mql, addEventListener() {}, removeEventListener() {}, location: {origin: 'http://127.0.0.1:5180'}}
}
