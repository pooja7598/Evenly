import { Link } from 'react-router'

// Vermilion header band: white wordmark + screen title on every screen.
export function Header({ title, back, pill }) {
  return (
    <header className="bg-vermilion text-white px-5 pb-6 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <div className="flex items-center justify-between gap-3 min-h-10">
        <div className="flex items-center gap-2">
          {back && (
            <Link
              to={back}
              aria-label="Back"
              className="-ml-2 grid size-10 place-items-center rounded-full hover:bg-white/15"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </Link>
          )}
          <Link to="/" className="text-[28px] font-extrabold tracking-tight leading-none">
            evenly.
          </Link>
        </div>
        {pill && (
          <span className="max-w-[55%] truncate rounded-full bg-white px-4 py-2 text-sm font-semibold text-charcoal">
            {pill}
          </span>
        )}
      </div>
      <h1 className="mt-4 text-[28px] font-extrabold leading-tight tracking-tight">{title}</h1>
    </header>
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

export function Card({ className = '', ...props }) {
  return <div className={`rounded-3xl border border-line bg-card ${className}`} {...props} />
}

const AVATAR_COLOURS = ['bg-bubblegum', 'bg-lime', 'bg-butter', 'bg-lavender text-white']

export function Avatar({ name, index = 0, size = 'size-10' }) {
  const initial = (name || '?').trim().charAt(0).toUpperCase()
  return (
    <span
      aria-hidden="true"
      className={`${size} ${AVATAR_COLOURS[index % AVATAR_COLOURS.length]} grid shrink-0 place-items-center rounded-full text-base font-bold`}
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
