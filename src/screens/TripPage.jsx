import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { useAuth } from '../lib/auth'
import { getTrip, shareLink, whatsAppUrl, splitLabel, formatRupees } from '../lib/trips'
import { Page, Header, Main, PrimaryButton, SecondaryButton, Card, Avatar, Loading, Notice } from '../components/ui'

export default function TripPage() {
  const { tripId } = useParams()
  const { user } = useAuth()
  const [trip, setTrip] = useState(undefined)
  const [error, setError] = useState(null)
  const [billNote, setBillNote] = useState(false)

  useEffect(() => {
    getTrip(tripId).then(setTrip).catch((e) => setError(e.message))
  }, [tripId])

  if (error || trip === null) {
    return (
      <Page>
        <Header title="Trip" back="/" />
        <Main>
          <Notice title="Can't open this trip">
            {error ?? "It doesn't exist, or this phone isn't part of it."}
          </Notice>
        </Main>
      </Page>
    )
  }
  if (trip === undefined) {
    return (
      <Page>
        <Header title="Trip" back="/" />
        <Main>
          <Loading />
        </Main>
      </Page>
    )
  }

  const members = trip.members ?? []
  const bills = trip.bills ?? []
  const link = shareLink(trip.share_code)

  return (
    <Page>
      <Header title={trip.name} back="/" />
      <Main className="flex flex-col gap-6">
        <p className="-mt-1 text-muted">
          {members.length} {members.length === 1 ? 'person' : 'people'} · Split: {splitLabel(trip.default_split)}
        </p>

        <SecondaryButton
          as="a"
          href={whatsAppUrl(trip.name, link)}
          target="_blank"
          rel="noopener noreferrer"
        >
          <WhatsAppIcon />
          Share trip link
        </SecondaryButton>

        <section aria-labelledby="members-heading">
          <h2 id="members-heading" className="mb-3 text-lg font-bold">
            Who's in
          </h2>
          <Card>
            <ul>
              {members.map((m, i) => (
                <li
                  key={m.id}
                  className="flex items-center gap-3 border-b border-line px-5 py-3 last:border-b-0"
                >
                  <Avatar name={m.name} index={i} />
                  <span className="flex-1 truncate text-[17px] font-semibold">{m.name}</span>
                  {m.user_id === user.id ? (
                    <Tag className="bg-butter">You{m.is_starter ? ' · Started it' : ''}</Tag>
                  ) : m.user_id ? (
                    <Tag className="bg-lime">Joined</Tag>
                  ) : (
                    <Tag className="bg-cream text-muted">Not joined yet</Tag>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </section>

        <section aria-labelledby="bills-heading">
          <h2 id="bills-heading" className="mb-3 text-lg font-bold">
            Bills
          </h2>
          {bills.length === 0 ? (
            <Card className="p-6 text-center">
              <p className="text-lg font-bold">No bills yet</p>
              <p className="mt-1 text-muted">Add the first one when someone pays for something.</p>
            </Card>
          ) : (
            <Card>
              <ul>
                {bills.map((b) => (
                  <li key={b.id} className="flex justify-between border-b border-line px-5 py-3 last:border-b-0">
                    <span className="font-semibold">{b.title}</span>
                    <span className="font-bold">{formatRupees(b.amount_paise)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </section>

        <div className="sticky bottom-0 -mx-5 mt-auto bg-cream/95 px-5 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur">
          <PrimaryButton type="button" onClick={() => setBillNote(true)}>
            <span aria-hidden="true" className="text-2xl leading-none">+</span>
            Add bill
          </PrimaryButton>
          {billNote && (
            <p role="status" className="mt-2 text-center text-sm text-muted">
              Adding bills is the next screen we build.
            </p>
          )}
        </div>
      </Main>
    </Page>
  )
}

function Tag({ className = '', children }) {
  return (
    <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${className}`}>{children}</span>
  )
}

function WhatsAppIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.8 11.9 11.9 0 004.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.5-.3z" />
    </svg>
  )
}
