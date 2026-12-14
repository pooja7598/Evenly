import { Link } from 'react-router'

// Vermilion header band.
// Top-level screens: white wordmark, optional status pill, title underneath.
// Inner screens (pass `back`): white square back button with the title beside it.
export function Header({ title, back, pill, pillIcon }) {
  if (back) {
    return (
      <header className="bg-vermilion px-5 pb-5 pt-[max(1.25rem,env(safe-area-inset-top))] text-white">
        <div className="flex items-center gap-3">
          <Link
            to={back}
            aria-label="Back"
            className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-charcoal"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
          <h1 className="min-w-0 truncate text-[26px] leading-tight font-extrabold tracking-tight">{title}</h1>
        </div>
      </header>
    )
  }
  return (
    <header className="bg-vermilion px-5 pb-6 pt-[max(1.25rem,env(safe-area-inset-top))] text-white">
      <div className="flex min-h-10 items-center justify-between gap-3">
        <Link to="/" className="text-[28px] leading-none font-extrabold tracking-tight">
          evenly.
        </Link>
        {pill && <StatusPill icon={pillIcon}>{pill}</StatusPill>}
      </div>
      <h1 className="mt-4 text-[28px] leading-tight font-extrabold tracking-tight">{title}</h1>
    </header>
  )
}

export function StatusPill({ icon, children }) {
  return (
    <span className="flex max-w-[60%] items-center gap-1.5 truncate rounded-full bg-white px-4 py-2 text-sm font-semibold text-charcoal">
      {icon === 'lock' && <LockIcon />}
      <span className="truncate">{children}</span>
    </span>
  )
}

export function LockIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="5" y="11" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="2.2" />
      <path d="M8 11V8a4 4 0 018 0v3" stroke="currentColor" strokeWidth="2.2" />
    </svg>
  )
}

// Muted context line under the header, e.g. "Mahabaleshwar trip · open".
export function Context({ children }) {
  return <p className="-mt-1 text-[15px] text-muted">{children}</p>
}

// Reassurance line at the bottom of every screen.
export function Footer({ children }) {
  return (
    <footer className="border-t border-line px-5 py-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center text-[15px] text-muted">
      {children}
    </footer>
  )
}

export function Page({ children }) {
  return <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col bg-cream">{children}</div>
}

export function Main({ children, className = '' }) {
  return <main className={`flex-1 px-5 py-6 ${className}`}>{children}</main>
}

const base =
  'flex w-full items-center justify-center gap-2 rounded-2xl px-5 font-bold transition-transform active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed'

// Main action: Vermilion with white 18px bold text.
export function PrimaryButton({ as: As = 'button', className = '', ...props }) {
  return <As className={`${base} min-h-14 bg-vermilion text-[18px] text-white ${className}`} {...props} />
}

export function SecondaryButton({ as: As = 'button', className = '', ...props }) {
  return (
    <As
      className={`${base} min-h-14 border-2 border-charcoal bg-card text-[18px] text-charcoal ${className}`}
      {...props}
    />
  )
}

// Lighter secondary action ("Not yet", "Add one more bill").
export function QuietButton({ as: As = 'button', className = '', ...props }) {
  return (
    <As
      className={`${base} min-h-14 border border-line bg-card text-[17px] font-semibold text-charcoal ${className}`}
      {...props}
    />
  )
}

export const inputClass =
  'w-full min-h-14 rounded-2xl border-2 border-charcoal bg-card px-4 text-[17px] text-charcoal placeholder:text-muted/70 focus:outline-none aria-invalid:border-vermilion'

export function Card({ className = '', ...props }) {
  return <div className={`rounded-3xl border border-line bg-card ${className}`} {...props} />
}

const AVATAR_COLOURS = ['bg-bubblegum', 'bg-lime', 'bg-butter', 'bg-lavender text-white']

// Pass muted for people who haven't joined yet (neutral avatar, like the wireframes).
export function Avatar({ name, index = 0, size = 'size-10', muted = false }) {
  const initial = (name || '?').trim().charAt(0).toUpperCase()
  const colour = muted ? 'bg-[#EFEAE0] text-charcoal' : AVATAR_COLOURS[index % AVATAR_COLOURS.length]
  return (
    <span
      aria-hidden="true"
      className={`${size} ${colour} grid shrink-0 place-items-center rounded-full text-base font-bold`}
    >
      {initial}
    </span>
  )
}

export function Notice({ title, children }) {
  return (
    <Card className="p-5">
      <p className="text-lg font-bold">{title}</p>
      <div className="mt-1 text-muted">{children}</div>
    </Card>
  )
}

export function Loading({ label = 'Loading…' }) {
  return (
    <p role="status" className="py-10 text-center text-muted">
      {label}
    </p>
  )
}

// Lavender rounded square with a small mountain, used next to trip names.
export function TripIcon() {
  return (
    <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-lavender text-white">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path d="M3 19l6-9 4 6 2-3 6 6H3z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        <circle cx="16.5" cy="7" r="1.8" fill="currentColor" />
      </svg>
    </span>
  )
}
