/**
 * Keyboard dismissal for trigger-owned popovers (jobs list, devflow board):
 * Escape while the surface is open closes it and returns focus to its trigger.
 */
import type { KeyboardEvent, RefObject } from 'react'

/**
 * Build the root-level keydown handler that closes an open popover on Escape
 * and refocuses its trigger. Other keys — and Escape while closed — pass
 * through untouched.
 * @param open - whether the surface is showing.
 * @param setOpen - state setter invoked with false on Escape.
 * @param trigger - the button focus returns to after the close.
 * @returns the keydown handler for the popover root.
 */
export function escapeDismissHandler(
  open: boolean,
  setOpen: (open: boolean) => void,
  trigger: RefObject<HTMLButtonElement | null>,
): (event: KeyboardEvent<HTMLDivElement>) => void {
  return (event) => {
    if (event.key !== 'Escape' || !open) return
    event.preventDefault()
    setOpen(false)
    trigger.current?.focus()
  }
}
