import {type JSX} from 'solid-js'

import {openLabelInfo, warmLabeler} from './LabelInfo'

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

/*
 * A label someone gave (it has a labeler): pressing it shows what it means
 * and which labeler gave it. `subject`: the account the
 * label is about (the post's author, or the profile), so a label it gave
 * itself says so. Notes from your own settings (a muted word) aren't
 * pressable; nor is a settings preview.
 */
export function LabelPill(props: {name: string; src?: string; desc?: string; account?: boolean; exp?: string; subject?: string; as?: 'li' | 'span'; preview?: LabelStyle; plain?: boolean}) {
  const style = () => props.preview ?? (props.src ? settings.labelStyles[props.src] : undefined)
  const cls = () => `pill label-pill${style() ? ` label-${style()!.look}` : ''}`
  const body = () =>
    props.src && !props.preview && !props.plain ? (
      <button
        type="button"
        class={`${cls()} label-btn`}
        style={labelLookStyle(style())}
        aria-haspopup="dialog"
        onPointerEnter={() => warmLabeler(props.subject === props.src ? undefined : props.src)}
        onFocus={() => warmLabeler(props.subject === props.src ? undefined : props.src)}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          openLabelInfo({name: props.name, src: props.src!, desc: props.desc, account: props.account, exp: props.exp, subject: props.subject})
        }}
      >
        {props.name}
      </button>
    ) : (
      <span class={cls()} style={labelLookStyle(style())}>
        {props.name}
      </span>
    )
  return props.as === 'span' ? body() : <li class="label-item">{body()}</li>
}
