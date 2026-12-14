import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../lib/auth'
import { listMyTrips, formatTripDates } from '../lib/trips'
import { Page, Header, Main, PrimaryButton, Card, Loading, Notice, Footer, TripIcon } from '../components/ui'
import { Alerts } from '../components/Alerts'

export default function Home() {
  const { user } = useAuth()
  const [trips, setTrips] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    listMyTrips(user.id).then(setTrips).catch((e) => setError(e.message))
  }, [user.id])

  return (
    <Page>
      <Header title="My trips" />
      <Main className="flex flex-col gap-6">
        <Alerts />
        <PrimaryButton as={Link} to="/start" className="min-h-16 text-[18px]">
          <span aria-hidden="true" className="text-2xl leading-none">+</span>
          Start a trip
        </PrimaryButton>

        <section aria-labelledby="trips-heading">
          <h2 id="trips-heading" className="mb-3 text-lg font-bold">
            Your trips
          </h2>
          {error && <Notice title="Couldn't load your trips">{error}</Notice>}
          {!error && trips === null && <Loading />}
          {trips?.length === 0 && (
            <Card className="p-6 text-center">
              <p className="text-lg font-bold">No trips yet</p>
              <p className="mt-1 text-muted">
                Start one for your next trip or night out. Friends join from a link, no signup.
              </p>
            </Card>
          )}
          {trips?.length > 0 && (
            <ul className="flex flex-col gap-3">
              {trips.map((t) => (
                <li key={t.id}>
                  <Link
                    to={`/trips/${t.id}`}
                    className="flex items-center gap-3 rounded-3xl border border-line bg-card p-4 active:bg-cream"
                  >
                    <TripIcon />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-lg font-bold">{t.name}</p>
                      <p className="text-sm text-muted">
                        {[
                          formatTripDates(t.start_date, t.end_date),
                          `${t.memberCount} ${t.memberCount === 1 ? 'person' : 'people'}`,
                          t.iStarted ? 'You started it' : null,
                          t.closed_at ? 'Closed' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0 text-muted">
                      <path d="M9 5l7 7-7 7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </Main>
      <Footer>Works in your browser. Nothing to install.</Footer>
    </Page>
  )
}
