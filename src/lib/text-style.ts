/*
 * Bold, italic, underline and strikethrough for post text. Posts are plain
 * text, so the styling is in the characters themselves, the only kind that
 * shows the same to everyone: bold and italic letters and digits from
 * Unicode's sans-serif mathematical set (𝗯𝗼𝗹𝗱, 𝘪𝘵𝘢𝘭𝘪𝘤, 𝙗𝙤𝙩𝙝), and a
 * combining low line or long stroke after each character for underline and
 * strikethrough. Any character without a styled form is left as it is.
 *
 * Applying a style to a stretch that's already all in that style takes it
 * off again, as text editors do.
 */
export type TextStyle = 'bold' | 'italic' | 'underline' | 'strike'

const UNDER = 0x332
const STRIKE = 0x336

/* Sans-serif mathematical alphanumerics: plain, bold, italic, bold italic. */
const UPPER = {bold: 0x1d5d4, italic: 0x1d608, both: 0x1d63c}
const LOWER = {bold: 0x1d5ee, italic: 0x1d622, both: 0x1d656}
const DIGIT_BOLD = 0x1d7ec

type Cell = {base: string; bold: boolean; italic: boolean; under: boolean; strike: boolean}

function decode(cp: number): {base: string; bold: boolean; italic: boolean} {
  for (const [kind, start] of Object.entries(UPPER)) {
    if (cp >= start && cp < start + 26) return {base: String.fromCharCode(65 + cp - start), bold: kind !== 'italic', italic: kind !== 'bold'}
  }
  for (const [kind, start] of Object.entries(LOWER)) {
    if (cp >= start && cp < start + 26) return {base: String.fromCharCode(97 + cp - start), bold: kind !== 'italic', italic: kind !== 'bold'}
  }
  if (cp >= DIGIT_BOLD && cp < DIGIT_BOLD + 10) return {base: String.fromCharCode(48 + cp - DIGIT_BOLD), bold: true, italic: false}
  return {base: String.fromCodePoint(cp), bold: false, italic: false}
}

function encode(c: Cell): string {
  const code = c.base.codePointAt(0)!
  const kind = c.bold && c.italic ? 'both' : c.bold ? 'bold' : c.italic ? 'italic' : undefined
  let ch = c.base
  if (kind && code >= 65 && code <= 90) ch = String.fromCodePoint(UPPER[kind] + code - 65)
  else if (kind && code >= 97 && code <= 122) ch = String.fromCodePoint(LOWER[kind] + code - 97)
  else if (c.bold && code >= 48 && code <= 57) ch = String.fromCodePoint(DIGIT_BOLD + code - 48)
  return ch + (c.under ? String.fromCharCode(UNDER) : '') + (c.strike ? String.fromCharCode(STRIKE) : '')
}

/** Characters with the marks that belong to them. */
function cells(text: string): Cell[] {
  const out: Cell[] = []
  for (const ch of text) {
    const cp = ch.codePointAt(0)!
    const last = out[out.length - 1]
    if ((cp === UNDER || cp === STRIKE) && last) {
      if (cp === UNDER) last.under = true
      else last.strike = true
      continue
    }
    out.push({...decode(cp), under: false, strike: false})
  }
  return out
}

/* Line breaks and spaces aren't underlined or struck, and don't count when deciding whether a stretch already has a style. */
const styleable = (c: Cell, style: TextStyle) => {
  if (/\s/.test(c.base)) return false
  if (style === 'bold' || style === 'italic') return /[A-Za-z0-9]/.test(c.base) && !(style === 'italic' && /[0-9]/.test(c.base))
  return true
}

const has = (c: Cell, style: TextStyle) => (style === 'bold' ? c.bold : style === 'italic' ? c.italic : style === 'underline' ? c.under : c.strike)
function set(c: Cell, style: TextStyle, on: boolean) {
  if (style === 'bold') c.bold = on
  else if (style === 'italic') c.italic = on
  else if (style === 'underline') c.under = on
  else c.strike = on
}

/** `text` with `style` on (or, if it's all on already, off). */
export function toggleStyle(text: string, style: TextStyle): string {
  const cs = cells(text)
  const targets = cs.filter((c) => styleable(c, style))
  if (!targets.length) return text
  const on = !targets.every((c) => has(c, style))
  for (const c of targets) set(c, style, on)
  return cs.map(encode).join('')
}

/**
 * Apply `style` to the selection [start, end) of `value` (UTF-16 offsets, as
 * a text box gives them). Returns the new value and the selection around the
 * same stretch, which may have grown.
 */
export function styleSelection(value: string, start: number, end: number, style: TextStyle): {value: string; start: number; end: number} {
  if (end <= start) return {value, start, end}
  /* Widen to whole characters, with their marks. */
  while (end < value.length && (value.charCodeAt(end) === UNDER || value.charCodeAt(end) === STRIKE || isLowSurrogate(value.charCodeAt(end)))) end++
  if (start > 0 && isLowSurrogate(value.charCodeAt(start))) start--
  const styled = toggleStyle(value.slice(start, end), style)
  return {value: value.slice(0, start) + styled + value.slice(end), start, end: start + styled.length}
}

const isLowSurrogate = (c: number) => c >= 0xdc00 && c <= 0xdfff

/** The keyboard shortcut for each style, as in text editors. */
export function styleForKey(e: {key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean}): TextStyle | undefined {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return undefined
  const k = e.key.toLowerCase()
  if (!e.shiftKey && k === 'b') return 'bold'
  if (!e.shiftKey && k === 'i') return 'italic'
  if (!e.shiftKey && k === 'u') return 'underline'
  if (e.shiftKey && k === 'x') return 'strike'
  return undefined
}

export const STYLE_LABEL: Record<TextStyle, string> = {bold: 'Bold', italic: 'Italic', underline: 'Underline', strike: 'Strikethrough'}
export const STYLE_KEYS: Record<TextStyle, string> = {bold: 'Ctrl+B', italic: 'Ctrl+I', underline: 'Ctrl+U', strike: 'Ctrl+Shift+X'}
