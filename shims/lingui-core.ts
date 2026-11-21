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
