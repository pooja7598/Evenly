import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { getTrip, getComingBack, confirmSettlement, sendNudge, whatsAppTextUrl, formatWholeRupees } from '../lib/trips'
import { Page, Header, Main, Card, Avatar, Loading, Notice, Footer, PrimaryButton, QuietButton, SecondaryButton } from '../components/ui'
import { PaymentStatus } from '../components/Status'

// Payer's view (wireframe page 3): who has paid you back.
export default function ComingBack() {
  const { tripId } = useParams()
  const [trip, setTrip] = useState(undefined)
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(null)

  const load = useCallback(
    () =>
      Promise.all([getTrip(tripId), getComingBack(tripId)])
        .then(([t, d]) => {
          setTrip(t)
          setData(d)
        })
        .catch((e) => setError(e.message)),
    [tripId],
  )
  useEffect(() => {
    load()
  }, [load])

  async function nudge(id) {
    setBusy(id)
    setError(null)
    try {
      await sendNudge(id)
      await load()
    } catch (e) {
      setError(e.message)
    }
    setBusy(null)
  }

  async function confirm(id) {
    setBusy(id)
    setError(null)
    try {
      await confirmSettlement(id)
      await load()
    } catch (e) {
      setError(e.message)
    }
    setBusy(null)
  }

  if (!data || !trip) {
    return (
      <Page>
        <Header title="Coming back to you" />
        <Main>{error ? <Notice title="Can't show this">{error}</Notice> : <Loading />}</Main>
      </Page>
    )
  }

  const members = trip.members ?? []
  const idx = (id) => members.findIndex((m) => m.id === id)
  const payments = data.payments ?? []
  const waiting = payments.filter((p) => p.status === 'says_paid')
  const notYet = payments.filter((p) => p.status === 'not_yet')
  const settled = payments.filter((p) => p.status === 'confirmed')
  const writtenOff = payments.filter((p) => p.status === 'written_off')
  const pct = data.total_rupees > 0 ? Math.round((data.back_rupees / data.total_rupees) * 100) : 0
  const summary = [
    `${settled.length} settled`,
    `${waiting.length} waiting for you`,
    `${notYet.length} not yet`,
    writtenOff.length ? `${writtenOff.length} written off` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <Page>
      <Header title="Coming back to you" pill={data.days_since_closed != null && trip.closed_at ? `${trip.name} · Day ${data.days_since_closed}` : trip.name} />
      <Main className="flex flex-col gap-4">
        {!trip.closed_at ? (
          <Notice title="Nothing to collect yet">
            Payments are worked out when the trip closes. Until then, My share shows what you're owed.
          </Notice>
        ) : payments.length === 0 ? (
          <Notice title="Nobody owes you on this trip">You're square with everyone.</Notice>
        ) : (
          <>
            <section aria-label="How much is back" className="rounded-[28px] bg-butter p-6">
              <div className="flex items-end justify-between gap-3">
                <p className="text-[44px] leading-none font-extrabold tracking-tight">{formatWholeRupees(data.back_rupees)}</p>
                <p className="pb-1 text-lg font-bold">of {formatWholeRupees(data.total_rupees)} back</p>
              </div>
              <div
                className="mt-4 h-4 overflow-hidden rounded-full bg-white"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                aria-label={`${pct}% back`}
              >
                <div className="h-full bg-lime" style={{ width: `${pct}%` }} />
              </div>
              <p className="mt-3 font-semibold">{summary}</p>
            </section>

            {waiting.map((p) => (
              <Card key={p.settlement_id} className="flex items-center gap-3 border-2 border-charcoal p-4">
                <Avatar name={p.name} index={idx(p.member_id)} />
                <div className="min-w-0 flex-1">
                  <p className="text-[17px] font-bold break-words">
                    {p.name} · {formatWholeRupees(p.amount_rupees)}
                  </p>
                  <div className="mt-1">
                    <PaymentStatus status={p.status} method={p.method} />
                  </div>
                </div>
                <div className="w-28 shrink-0">
                  <PrimaryButton onClick={() => confirm(p.settlement_id)} disabled={busy === p.settlement_id}>
                    {busy === p.settlement_id ? '…' : 'Confirm'}
                  </PrimaryButton>
                </div>
              </Card>
            ))}

            {notYet.map((p) => (
              <Card key={p.settlement_id} className="p-4">
                <div className="flex items-center gap-3">
                  <Avatar name={p.name} index={idx(p.member_id)} muted />
                  <div className="min-w-0 flex-1">
                    <p className="text-[17px] font-bold break-words">
                      {p.name} · {formatWholeRupees(p.amount_rupees)}
                    </p>
                    <p className="text-muted">
                      {!p.joined
                        ? 'Not yet · hasn’t opened the link'
                        : p.nudge === 'open'
                          ? 'Not yet · their reminder day has passed, so a nudge is open'
                          : p.nudge === 'sent'
                            ? 'Not yet · nudged'
                            : 'Not yet'}
                    </p>
                  </div>
                  <PaymentStatus status="not_yet" showNotYet />
                </div>

                {p.nudge === 'open' && (
                  <div className="mt-4">
                    <p className="rounded-2xl bg-bubblegum px-4 py-3 text-[16px]">
                      <strong>{p.name} will see, privately:</strong> “{p.nudge_text}”
                    </p>
                    <div className="mt-3 flex items-center gap-3">
                      <SecondaryButton
                        className="!min-h-12 flex-1 text-[17px]"
                        onClick={() => nudge(p.settlement_id)}
                        disabled={busy === p.settlement_id}
                      >
                        {busy === p.settlement_id ? 'Sending…' : 'Send a nudge'}
                      </SecondaryButton>
                      <span className="shrink-0 text-sm text-muted">1 per friend per trip</span>
                    </div>
                  </div>
                )}

                {p.nudge === 'sent' && (
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <span className="text-sm text-muted">Evenly nudged {p.name} in the app.</span>
                    <a
                      href={whatsAppTextUrl(p.nudge_text)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 text-sm font-semibold underline"
                    >
                      Also send on WhatsApp
                    </a>
                  </div>
                )}

                {p.nudge === 'locked' && p.joined && (
                  <p className="mt-2 text-sm text-muted">A nudge opens after their own reminder day.</p>
                )}
              </Card>
            ))}

            {(settled.length > 0 || writtenOff.length > 0) && (
              <Card>
                <ul>
                  {[...settled, ...writtenOff].map((p) => (
                    <li
                      key={p.settlement_id}
                      className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 last:border-b-0"
                    >
                      <span className="truncate text-[17px]">
                        {p.name} · {formatWholeRupees(p.amount_rupees)}
                      </span>
                      <PaymentStatus status={p.status} method={p.method} />
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </>
        )}

        {error && (
          <p role="alert" className="rounded-2xl bg-bubblegum px-4 py-3 font-semibold">
            {error}
          </p>
        )}

        <QuietButton as={Link} to={`/trips/${tripId}/me`}>
          Back to my share
        </QuietButton>
      </Main>
      <Footer>Only you see this list. Each friend sees only their own share.</Footer>
    </Page>
  )
}
