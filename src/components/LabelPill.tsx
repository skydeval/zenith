import {type JSX, Show} from 'solid-js'

import {openLabelInfo, warmLabeler} from './LabelInfo'
import {labelExempt, subjectAccountOf} from '../state/umbrae-exemptions'

import {labelInk} from '../lib/label-ink'

import {type LabelStyle, settings} from '../state/settings'

/*
 * A label on a post, in the colour and look you gave its labeler (Settings,
 * Moderation): an outline, a soft tint, or filled. Each look's text colour
 * is checked against the current surface and adjusted until it reads. Labelers you
 * haven't styled look as labels always have.
 */
export function labelLookStyle(style: LabelStyle | undefined): JSX.CSSProperties | undefined {
  if (!style || !/^#[0-9a-f]{6}$/i.test(style.color)) return undefined
  /* The text colour each look shows, checked to 4.5:1 on the current surface (lib/label-ink). */
  const ink = labelInk(style.color)
  return {'--lc': style.color, '--lc-ink': ink.solid, '--lc-text': style.look === 'solid' ? ink.solid : style.look === 'soft' ? ink.soft : ink.outline} as JSX.CSSProperties
}

/* Black or white text on a filled colour, whichever has more contrast (at least 4.5:1 for any colour). */
export function inkFor(hex: string) {
  return labelInk(hex).solid
}

/*
 * A label someone gave (it has a labeler): pressing it shows what it means
 * and which labeler gave it. `subject`: the account the
 * label is about (the post's author, or the profile), so a label it gave
 * itself says so. Notes from your own settings (a muted word) aren't
 * pressable; nor is a settings preview.
 */
export function LabelPill(props: {name: string; src?: string; desc?: string; account?: boolean; exp?: string; val?: string; uri?: string; cid?: string; subject?: string; as?: 'li' | 'span'; preview?: LabelStyle; plain?: boolean}) {
  const style = () => props.preview ?? (props.src ? settings.labelStyles[props.src] : undefined)
  const cls = () => `pill label-pill${style() ? ` label-${style()!.look}` : ''}`
  /* A label with a blank name (shown as colour only) is still named for screen readers and on hover. */
  const blankName = () => (props.name.trim() ? undefined : props.val || 'Label')
  const body = () =>
    props.src && !props.preview && !props.plain ? (
      <button
        type="button"
        class={`${cls()} label-btn`}
        style={labelLookStyle(style())}
        aria-haspopup="dialog"
        aria-label={blankName()}
        title={blankName()}
        onPointerEnter={() => warmLabeler(props.subject === props.src ? undefined : props.src)}
        onFocus={() => warmLabeler(props.subject === props.src ? undefined : props.src)}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          openLabelInfo({name: props.name, src: props.src!, desc: props.desc, account: props.account, exp: props.exp, subject: props.subject, val: props.val, uri: props.uri, cid: props.cid})
        }}
      >
        {props.name}
      </button>
    ) : (
      <span class={cls()} style={labelLookStyle(style())} aria-label={blankName()} title={blankName()} role={blankName() ? 'img' : undefined}>
        {props.name}
      </span>
    )
  /* Umbrae: a label you chose not to apply to this account goes at once (its views are read without it after). */
  const exempted = () => labelExempt(subjectAccountOf(props.uri ?? '') ?? props.subject, props.src, props.val)
  return <Show when={!exempted()}>{props.as === 'span' ? body() : <li class="label-item">{body()}</li>}</Show>
}
