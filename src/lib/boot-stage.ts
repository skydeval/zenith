import {createRoot, createSignal} from 'solid-js'

/* Which start-up step is running, shown under Loading… and in the time-out message, so a hang says where it is. */
const stage = createRoot(() => createSignal('starting'))
export const bootStage = stage[0]
export const setBootStage = (s: string) => {
  stage[1](s)
  console.info(`[boot] ${s}`)
}
