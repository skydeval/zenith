import {createMemo, For, type JSX} from 'solid-js'

import {highlightPieces} from '../lib/compose-highlight'

/*
 * The composer's text box. It stays a real text box (typing, spelling,
 * undo, screen readers and keyboards all work as they do anywhere), and the
 * same text is drawn behind it with links, mentions and hashtags coloured
 * and anything past the limit marked. It grows with what's written.
 *
 * Images pasted or dropped onto it are handed to `onFiles`.
 */
export function ComposeField(props: {
  id: string
  value: string
  onInput: (value: string) => void
  limit: number
  placeholder?: string
  ref?: (el: HTMLTextAreaElement) => void
  onFocus?: (el: HTMLTextAreaElement) => void
  describedBy?: string
  invalid?: boolean
  onFiles?: (files: File[]) => void
  /** Smaller text, for the thread's later posts. */
  small?: boolean
}): JSX.Element {
  const pieces = createMemo(() => highlightPieces(props.value, props.limit))
  const images = (list: FileList | null | undefined) => [...(list ?? [])].filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'))
  return (
    <div class="cf" classList={{small: !!props.small}}>
      <div class="cf-mirror" aria-hidden="true">
        <For each={pieces()}>
          {(p) =>
            p.kind || p.over ? (
              <span class={p.kind ? `cf-${p.kind}` : undefined} classList={{'cf-over': !!p.over}}>
                {p.text}
              </span>
            ) : (
              p.text
            )
          }
        </For>
        {/* Keeps a last empty line its height. */}
        {'​'}
      </div>
      <textarea
        ref={(el) => props.ref?.(el)}
        id={props.id}
        class="cf-input"
        data-style-menu
        rows={1}
        spellcheck
        placeholder={props.placeholder}
        value={props.value}
        aria-describedby={props.describedBy}
        aria-invalid={props.invalid}
        onInput={(e) => props.onInput(e.currentTarget.value)}
        onFocus={(e) => props.onFocus?.(e.currentTarget)}
        onPaste={(e) => {
          const files = images(e.clipboardData?.files)
          if (!files.length || !props.onFiles) return
          e.preventDefault()
          props.onFiles(files)
        }}
        onDragOver={(e) => {
          if (props.onFiles && [...(e.dataTransfer?.items ?? [])].some((i) => i.kind === 'file')) e.preventDefault()
        }}
        onDrop={(e) => {
          const files = images(e.dataTransfer?.files)
          if (!files.length || !props.onFiles) return
          e.preventDefault()
          props.onFiles(files)
        }}
      />
    </div>
  )
}

/** Put `text` where the caret is in `field` (replacing any selection), as typing would. */
export function insertAtCaret(field: HTMLTextAreaElement, text: string) {
  field.focus()
  /* As typed, so Undo takes it back; setRangeText where the browser has no insertText. */
  if (document.execCommand?.('insertText', false, text)) return
  field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end')
  field.dispatchEvent(new Event('input', {bubbles: true}))
}
