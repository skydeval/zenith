/*
 * Text formatting written into a post's text, read as it's shown:
 * *italic*, **bold**, ***bold italic***, ~~strikethrough~~ and `code`.
 * The markers stay in the post (other apps show them as typed); here they're
 * hidden and the text between them is styled. Formatting nests (`**a *b***`
 * aside); code holds no formatting inside it. A `\` before a marker shows it
 * as typed. Markers never sit inside a link, mention or hashtag.
 */

export const ITALIC = 1
export const BOLD = 2
export const STRIKE = 4
export const CODE = 8

export type Marks = {
  /** Per UTF-16 unit: the styles on it. */
  style: Uint8Array
  /** Per UTF-16 unit: 1 for a marker (or escaping backslash) that isn't shown. */
  hidden: Uint8Array
}

export type Run = {text: string; style: number}

const MARKERS: [string, number][] = [
  ['***', ITALIC | BOLD],
  ['**', BOLD],
  ['~~', STRIKE],
  ['*', ITALIC],
]
const MARK_CHARS = new Set(['*', '~', '`', '\\'])

/** `opaque[i]`: unit i is inside a link, mention or hashtag (no markers there). */
export function parseMarks(text: string, opaque?: Uint8Array): Marks {
  const n = text.length
  const style = new Uint8Array(n)
  const hidden = new Uint8Array(n)
  const free = (i: number) => !opaque || !opaque[i]
  /* How many of `ch` run from i. */
  const runAt = (i: number, ch: string, hi: number) => {
    let k = i
    while (k < hi && text[k] === ch && free(k)) k++
    return k - i
  }
  const apply = (from: number, to: number, s: number) => {
    for (let i = from; i < to; i++) style[i] |= s
  }

  function parse(lo: number, hi: number) {
    let i = lo
    while (i < hi) {
      const c = text[i]!
      if (!free(i) || !MARK_CHARS.has(c)) {
        i++
        continue
      }
      /* An escaped marker shows as typed. */
      if (c === '\\') {
        const next = text[i + 1]
        if (i + 1 < hi && next && next !== '\\' && MARK_CHARS.has(next) && free(i + 1)) {
          hidden[i] = 1
          i += 2
        } else i++
        continue
      }
      if (c === '`') {
        const close = findCode(i + 1, hi)
        if (close !== undefined) {
          hidden[i] = hidden[close] = 1
          apply(i + 1, close, CODE)
          i = close + 1
        } else i++
        continue
      }
      const run = runAt(i, c, hi)
      let matched = false
      for (const [m, s] of MARKERS) {
        if (m[0] !== c || m.length > run) continue
        /* Only the whole run opens (so `**` never opens as `*`), save `***` opening `**` or `*` around another. */
        if (m.length !== run && !(run === 3 && c === '*')) continue
        const close = findClose(i + m.length, hi, m)
        if (close === undefined) continue
        for (let k = 0; k < m.length; k++) hidden[i + k] = hidden[close + k] = 1
        apply(i + m.length, close, s)
        parse(i + m.length, close)
        i = close + m.length
        matched = true
        break
      }
      if (!matched) i += run
    }
  }

  /* The closing backtick on the same line, with something between. */
  function findCode(from: number, hi: number): number | undefined {
    for (let k = from; k < hi; k++) {
      if (text[k] === '\n') return undefined
      if (text[k] === '`' && free(k)) return k > from ? k : undefined
    }
    return undefined
  }

  /*
   * The closing marker: a run of exactly the marker, after text that doesn't
   * start or end with a space (so "2 * 3 * 4" stays as typed). Code spans and
   * escapes between are stepped over.
   */
  function findClose(from: number, hi: number, m: string): number | undefined {
    const ch = m[0]!
    if (from >= hi || /\s/.test(text[from]!)) return undefined
    let k = from
    while (k < hi) {
      const c = text[k]!
      if (!free(k)) {
        k++
        continue
      }
      if (c === '\\') {
        k += 2
        continue
      }
      if (c === '`') {
        const close = findCode(k + 1, hi)
        k = close !== undefined ? close + 1 : k + 1
        continue
      }
      if (c === ch) {
        const run = runAt(k, ch, hi)
        const fits = run === m.length || (ch === '*' && run > m.length && run <= 3)
        if (fits && k > from && !/\s/.test(text[k - 1]!)) {
          /* For a longer run, the marker closes at its end (`**a *b***`: the `*` closes first). */
          return k + run - m.length
        }
        k += run
        continue
      }
      k++
    }
    return undefined
  }

  parse(0, n)
  return {style, hidden}
}

/** The shown text of [from, to) in runs of one style, markers left out. */
export function markRuns(text: string, marks: Marks, from: number, to: number): Run[] {
  const out: Run[] = []
  let cur: Run | undefined
  for (let i = from; i < to; i++) {
    if (marks.hidden[i]) continue
    const s = marks.style[i]!
    if (cur && cur.style === s) cur.text += text[i]
    else out.push((cur = {text: text[i]!, style: s}))
  }
  return out
}

/** Whether the text could hold any formatting (a quick check before parsing). */
export function mayHaveMarks(text: string): boolean {
  return /[*~`]/.test(text)
}
