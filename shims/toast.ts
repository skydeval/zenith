/*
 * A stand-in for `#/components/Toast`, for the shared modules: their toasts go
 * to the app's message area (a polite live region in the shell).
 */
import {showMessage} from '../src/state/interactions'

export function show(text: string, _opts?: {type?: string}) {
  showMessage(text)
}

export default {show}
