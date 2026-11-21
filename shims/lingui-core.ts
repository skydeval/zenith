/*
 * Lingui without the build-time macro. Shared modules build message
 * descriptors with `msg` and render them with `i18n._`; here a descriptor's
 * message is its English source text, interpolated. Translations come later.
 */
export type MessageDescriptor = {id?: string; message?: string; values?: Record<string, unknown>}

function render(d: MessageDescriptor | string, values?: Record<string, unknown>) {
  if (typeof d === 'string') return d
  const vals = {...d.values, ...values}
  return (d.message ?? d.id ?? '').replace(/\{(\w+)\}/g, (_, k: string) => String(vals[k] ?? ''))
}

export const i18n = {
  _: render,
  t: render,
  locale: 'en',
}

/** `msg` and `t` as tagged templates: `msg\`Hello ${name}\``. */
export function msg(strings: TemplateStringsArray | MessageDescriptor, ...exprs: unknown[]): MessageDescriptor {
  if (!Array.isArray(strings)) return strings as MessageDescriptor
  const parts = strings as TemplateStringsArray
  let message = ''
  const values: Record<string, unknown> = {}
  parts.forEach((s, i) => {
    message += s
    if (i < exprs.length) {
      values[String(i)] = exprs[i]
      message += `{${i}}`
    }
  })
  return {message, values}
}

export const t = (strings: TemplateStringsArray, ...exprs: unknown[]) => render(msg(strings, ...exprs))
export const defineMessage = msg

const cardinal = new Intl.PluralRules('en')
const ordinal = new Intl.PluralRules('en', {type: 'ordinal'})

/** `plural(n, {one: '# item', other: '# items', '=0': 'none'})`, as the macro renders it. */
export function plural(n: number, forms: Record<string, string>): string {
  const pick = forms[`=${n}`] ?? forms[cardinal.select(n)] ?? forms.other ?? ''
  return pick.replace(/#/g, String(n))
}

export function selectOrdinal(n: number, forms: Record<string, string>): string {
  const pick = forms[`=${n}`] ?? forms[ordinal.select(n)] ?? forms.other ?? ''
  return pick.replace(/#/g, String(n))
}

export function select(value: string, forms: Record<string, string>): string {
  return forms[value] ?? forms.other ?? ''
}
