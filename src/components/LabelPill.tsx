import {type JSX} from 'solid-js'

import {type LabelStyle, settings} from '../state/settings'

/*
 * A label on a post, in the colour and look you gave its labeler (Settings,
 * Moderation): an outline, a soft tint, or filled. Filled ones pick dark or
 * light text by the colour's brightness, so they always read. Labelers you
 * haven't styled look as labels always have.
 */
export function labelLookStyle(style: LabelStyle | undefined): JSX.CSSProperties | undefined {
  if (!style || !/^#[0-9a-f]{6}$/i.test(style.color)) return undefined
  return {'--lc': style.color, '--lc-ink': inkFor(style.color)} as JSX.CSSProperties
}

/* Black or white text on a filled colour, whichever reads better (WCAG relative luminance). */
export function inkFor(hex: string) {
  const ch = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const l = 0.2126 * ch(1) + 0.7152 * ch(3) + 0.0722 * ch(5)
  return l > 0.179 ? '#111' : '#fff'
}

export function LabelPill(props: {name: string; src?: string; as?: 'li' | 'span'; preview?: LabelStyle}) {
  const style = () => props.preview ?? (props.src ? settings.labelStyles[props.src] : undefined)
  const cls = () => `pill label-pill${style() ? ` label-${style()!.look}` : ''}`
  return props.as === 'span' ? (
    <span class={cls()} style={labelLookStyle(style())}>
      {props.name}
    </span>
  ) : (
    <li class={cls()} style={labelLookStyle(style())}>
      {props.name}
    </li>
  )
}
