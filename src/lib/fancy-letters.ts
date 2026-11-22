/*
 * Fancy letters: whole alphabets from Unicode (𝓼𝓬𝓻𝓲𝓹𝓽, 𝖋𝖗𝖆𝖐𝖙𝖚𝖗, 𝕕𝕠𝕦𝕓𝕝𝕖, ⓑⓤⓑⓑⓛⓔ,
 * sᴍᴀʟʟ ᴄᴀᴘs…). They show the same in every app, but screen readers read
 * them badly (letter by letter, by their Unicode names, or not at all), so
 * the composer says so where it offers them. Any of them turns back into
 * plain letters with `plainLetters`.
 */
export type Alphabet = 'script' | 'fraktur' | 'double' | 'mono' | 'bubble' | 'smallcaps' | 'wide' | 'upsidedown'

export const ALPHABETS: Array<{id: Alphabet; label: string; sample: string}> = [
  {id: 'script', label: 'Script', sample: ''},
  {id: 'fraktur', label: 'Fraktur', sample: ''},
  {id: 'double', label: 'Double-struck', sample: ''},
  {id: 'mono', label: 'Monospace', sample: ''},
  {id: 'bubble', label: 'Bubble', sample: ''},
  {id: 'smallcaps', label: 'Small caps', sample: ''},
  {id: 'wide', label: 'Wide', sample: ''},
  {id: 'upsidedown', label: 'Upside down', sample: ''},
]

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const LOWER = 'abcdefghijklmnopqrstuvwxyz'
const DIGITS = '0123456789'

/** plain character → fancy character, per alphabet. */
const MAPS = {} as Record<Alphabet, Map<string, string>>

function run(start: number, plain: string, holes: Record<string, string> = {}) {
  const m = new Map<string, string>()
  ;[...plain].forEach((c, i) => m.set(c, holes[c] ?? String.fromCodePoint(start + i)))
  return m
}
const merge = (...ms: Map<string, string>[]) => new Map(ms.flatMap((m) => [...m]))

/* Bold script and bold fraktur have no gaps; double-struck borrows a few letters from Letterlike Symbols. */
MAPS.script = merge(run(0x1d4d0, UPPER), run(0x1d4ea, LOWER))
MAPS.fraktur = merge(run(0x1d56c, UPPER), run(0x1d586, LOWER))
MAPS.double = merge(
  run(0x1d538, UPPER, {C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ'}),
  run(0x1d552, LOWER),
  run(0x1d7d8, DIGITS),
)
MAPS.mono = merge(run(0x1d670, UPPER), run(0x1d68a, LOWER), run(0x1d7f6, DIGITS))
MAPS.bubble = merge(run(0x24b6, UPPER), run(0x24d0, LOWER), new Map([['0', '⓪'], ...[...'123456789'].map((d, i) => [d, String.fromCodePoint(0x2460 + i)] as [string, string])]))
MAPS.wide = merge(run(0xff21, UPPER), run(0xff41, LOWER), run(0xff10, DIGITS), new Map([[' ', '　'], ['!', '！'], ['?', '？'], [',', '，'], ['.', '．']]))
const SMALL = 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀsᴛᴜᴠᴡxʏᴢ'
MAPS.smallcaps = new Map([...LOWER].map((c, i) => [c, [...SMALL][i]!] as [string, string]))
const FLIP: Record<string, string> = {
  a: 'ɐ', b: 'q', c: 'ɔ', d: 'p', e: 'ǝ', f: 'ɟ', g: 'ƃ', h: 'ɥ', i: 'ᴉ', j: 'ɾ', k: 'ʞ', l: 'l', m: 'ɯ', n: 'u', o: 'o', p: 'd', q: 'b', r: 'ɹ', s: 's', t: 'ʇ', u: 'n', v: 'ʌ', w: 'ʍ', x: 'x', y: 'ʎ', z: 'z',
  A: '∀', B: 'ꓭ', C: 'Ɔ', D: 'ꓷ', E: 'Ǝ', F: 'Ⅎ', G: '⅁', H: 'H', I: 'I', J: 'ſ', K: 'ꓘ', L: '˥', M: 'W', N: 'N', O: 'O', P: 'Ԁ', Q: 'Ό', R: 'ꓤ', S: 'S', T: 'ꓕ', U: '∩', V: 'Λ', W: 'M', X: 'X', Y: '⅄', Z: 'Z',
  '1': 'Ɩ', '2': 'ᄅ', '3': 'Ɛ', '4': 'ㄣ', '5': 'ϛ', '6': '9', '7': 'ㄥ', '8': '8', '9': '6', '0': '0',
  '.': '˙', ',': "'", "'": ',', '?': '¿', '!': '¡', '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', '&': '⅋', _: '‾',
}
MAPS.upsidedown = new Map(Object.entries(FLIP))

/* fancy character → plain, across every alphabet (for turning text back). Upside-down letters that are also ordinary letters are left alone. */
const PLAIN = new Map<string, string>()
for (const [id, m] of Object.entries(MAPS) as Array<[Alphabet, Map<string, string>]>) {
  for (const [plain, fancy] of m) {
    if (fancy === plain) continue
    if (id === 'upsidedown' && /^[A-Za-z0-9.,'?!()[\]{}<>_]$/.test(fancy)) continue
    if (!PLAIN.has(fancy)) PLAIN.set(fancy, plain)
  }
}

/** Plain letters back, from any of the alphabets (bold and italic are lib/text-style's). */
export function plainLetters(text: string): string {
  return [...text].map((c) => PLAIN.get(c) ?? c).join('')
}

/** `text` in `alphabet` (from plain letters first, so alphabets don't stack). */
export function toAlphabet(text: string, alphabet: Alphabet): string {
  const m = MAPS[alphabet]
  const out = [...plainLetters(text)].map((c) => m.get(c) ?? (alphabet === 'smallcaps' ? (m.get(c.toLowerCase()) ?? c) : c))
  /* Upside-down text also reads backwards, line by line. */
  if (alphabet === 'upsidedown') return out.join('').split('\n').map((line) => [...line].reverse().join('')).join('\n')
  return out.join('')
}

for (const a of ALPHABETS) a.sample = toAlphabet(a.label, a.id)
