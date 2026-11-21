import {createMemo} from 'solid-js'

import {compileBackdrop} from '#/horizon/backdrops/compile'
import {cssLayers} from '#/horizon/backdrops/css'
import {swatchDef} from '#/horizon/backdrops/swatch'
import {type BackdropDef} from '#/horizon/backdrops/registry'

import {theme} from '../state/theme'

/** A backdrop painted small, as the shared picker paints its swatches (swatchDef). Decorative. */
export function BackdropSwatch(props: {def: BackdropDef; size: number; round?: boolean}) {
  const style = createMemo(() => {
    const t = theme()
    const frame = {width: props.size, height: props.size}
    const compiled = compileBackdrop(swatchDef(props.def as never, t) as never, t, frame)
    if (!compiled) return {'background-color': '#ffffff'}
    const css = cssLayers(compiled, frame)
    return {
      'background-image': css.backgroundImage,
      'background-size': css.backgroundSize,
      'background-position': css.backgroundPosition,
      'background-repeat': css.backgroundRepeat,
      'background-color': css.backgroundColor,
    }
  })
  return (
    <span
      class="swatch-fill"
      aria-hidden="true"
      style={{...style(), width: `${props.size}px`, height: `${props.size}px`, 'border-radius': props.round ? '50%' : '12px'}}
    />
  )
}
