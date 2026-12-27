import { useId, useLayoutEffect } from 'react'

// What is unsaved, said to the person who is about to lose it. `true` gives the standard sentence.
export type Unsaved = string | boolean | null | undefined

const text = (unsaved: Unsaved) => (unsaved === true ? 'Endringene er ikke lagret.' : unsaved || '')

// One line per form, so several on a page never overwrite each other's.
const held = new Map<string, { message: string; discard?: () => void }>()

// While a form has unsaved changes, leaving the page by link, back button or tab asks first.
// Call it in the form itself. It lets go when the form is saved or goes away. `discard` is for a form that also
// keeps its changes elsewhere: called when the person leaves the page and says yes to losing them.
export function useUnsaved(unsaved: Unsaved, discard?: () => void) {
  const id = useId()
  const message = text(unsaved)
  useLayoutEffect(() => {
    if (!message) return
    held.set(id, { message, discard })
    return () => {
      held.delete(id)
    }
  }, [id, message])
}

export const unsavedMessage = () => [...new Set([...held.values()].map((form) => form.message))].join(' ')
export const discardUnsaved = () => held.forEach((form) => form.discard?.())
export const forgetUnsaved = () => held.clear()

type Ask = (message: string, discard: () => void) => void
let ask: Ask = (_, discard) => discard()
// The app shell draws the question.
export function onAsk(next: Ask) {
  ask = next
}

// For a button that closes a form: asks when something is unsaved, otherwise discards right away.
export function confirmDiscard(unsaved: Unsaved, discard: () => void) {
  const message = text(unsaved)
  if (message) ask(message, discard)
  else discard()
}
