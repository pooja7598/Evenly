import { methodLabel } from '../lib/trips'

// Payment status: always a word, colour only backs it up.
// says_paid = Butter Yellow chip, confirmed = Lime Green chip with a tick and "Settled".
export function PaymentStatus({ status, method, showNotYet = false }) {
  const how = methodLabel(method)
  if (status === 'confirmed') {
    return (
      <span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full bg-lime px-3 py-1 text-sm font-semibold text-charcoal">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Settled{how ? ` · ${how}` : ''}
      </span>
    )
  }
  if (status === 'says_paid') {
    return (
      <span className="inline-flex shrink-0 whitespace-nowrap rounded-full bg-butter px-3 py-1 text-sm font-semibold text-charcoal">
        Says paid{how ? ` · ${how}` : ''}
      </span>
    )
  }
  if (status === 'written_off') {
    return <span className="inline-flex shrink-0 whitespace-nowrap rounded-full bg-line px-3 py-1 text-sm font-semibold">Written off</span>
  }
  if (status === 'not_yet' && showNotYet) {
    return <span className="inline-flex shrink-0 whitespace-nowrap rounded-full bg-[#EFEAE0] px-3 py-1 text-sm font-semibold text-muted">Not yet</span>
  }
  return null
}
