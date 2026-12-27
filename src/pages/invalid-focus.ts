import { useEffect, useRef } from 'react'

// Moves focus to the field an error is shown on.
export function useInvalidFocus(error: unknown) {
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (error) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [error])
  return form
}
