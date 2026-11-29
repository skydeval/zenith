const S32 = '234567abcdefghijklmnopqrstuvwxyz'

/** When a record key (a TID) was made, in ms since 1970; undefined for any other key. */
export function tidTime(rkey: string): number | undefined {
  if (!/^[2-7a-z]{13}$/.test(rkey)) return undefined
  let n = 0n
  for (const ch of rkey) n = n * 32n + BigInt(S32.indexOf(ch))
  return Number(n >> 10n) / 1000
}
