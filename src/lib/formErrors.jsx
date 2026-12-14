import { useCallback, useRef, useState } from 'react'

// Required-field errors, the same on every form:
// - nothing saves while a field has a problem
// - smooth scroll to the first problem, cursor in it, a short shake (not with "reduce motion")
// - every problem field gets a Vermilion border, a "!" and words under it (never colour alone)
// - a field's error goes away as soon as the person changes it
export function useFormErrors() {
  const [errors, setErrors] = useState({})
  const els = useRef({})

  // Attach to the element to scroll to and shake (an input, or a group's wrapper).
  const field = useCallback(
    (name) => (el) => {
      if (el) els.current[name] = el
      else delete els.current[name]
    },
    [],
  )

  // problems: [[name, message or null], ...] in screen order. Returns true when all is fine.
  function check(problems) {
    const next = {}
    for (const [name, message] of problems) if (message) next[name] = message
    setErrors(next)
    const first = problems.find(([, message]) => message)
    if (!first) return true
    // Wait a frame so the error text is on screen before scrolling to it.
    requestAnimationFrame(() => focusAndShake(els.current[first[0]]))
    return false
  }

  // One field only (e.g. a friend's name that's already on the trip); other errors stay.
  function flag(name, message) {
    setErrors((prev) => ({ ...prev, [name]: message }))
    requestAnimationFrame(() => focusAndShake(els.current[name]))
  }

  const clear = useCallback((...names) => {
    setErrors((prev) => {
      if (!names.some((n) => n in prev)) return prev
      const next = { ...prev }
      for (const n of names) delete next[n]
      return next
    })
  }, [])

  return { errors, check, clear, field, flag }
}

export function focusAndShake(el) {
  if (!el) return
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
  const target = el.matches('input, select, textarea, button')
    ? el
    : el.querySelector('input:not([disabled]):not([type=hidden]), select, textarea, button:not([disabled])')
  target?.focus({ preventScroll: true })
  if (!reduce) {
    el.classList.remove('field-shake')
    void el.offsetWidth // restart the animation
    el.classList.add('field-shake')
  }
}

// Props for an input: aria-invalid drives the Vermilion border (see inputClass), and the message is linked for screen readers.
export function errorProps(errors, name) {
  return errors[name]
    ? { 'aria-invalid': true, 'aria-describedby': `${name}-error` }
    : { 'aria-invalid': undefined }
}

// The words under a field. role="alert" so screen readers read it out when it appears.
export function FieldError({ name, errors }) {
  const message = errors[name]
  if (!message) return null
  return (
    <p id={`${name}-error`} role="alert" className="mt-2 flex items-start gap-1.5 text-[15px] font-semibold text-charcoal">
      <span
        aria-hidden="true"
        className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-vermilion text-[12px] leading-none font-extrabold text-white"
      >
        !
      </span>
      {message}
    </p>
  )
}

// Vermilion ring for a group of choices (who paid, category, split rows) that has a problem.
export const groupErrorClass = 'rounded-2xl ring-2 ring-vermilion ring-offset-4 ring-offset-cream'

// "*" next to the label of every required field.
export function Req() {
  return (
    <>
      <span aria-hidden="true" className="ml-1 text-vermilion">
        *
      </span>
      <span className="sr-only"> (required)</span>
    </>
  )
}
