import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { getTrip, getMyShare, markSaysPaid, formatWholeRupees } from '../lib/trips'
import { Page, Header, Main, Card, Avatar, Loading, Notice, Footer, PrimaryButton, SecondaryButton, QuietButton } from '../components/ui'
import { PaymentStatus } from '../components/Status'

// Settle one payment you owe (wireframe page 2).
export default function Settle() {
  const { tripId, settlementId } = useParams()
  const [trip, setTrip] = useState(undefined)
  const [payment, setPayment] = useState(undefined)
  const [error, setError] = useState(null)
  // pick -> done. Evenly never holds money or UPI IDs: people pay in their own UPI app or in cash.
  const [step, setStep] = useState('pick')
  const [busy, setBusy] = useState(null) // 'upi' | 'cash' while saving

  useEffect(() => {
    Promise.all([getTrip(tripId), getMyShare(tripId)])
      .then(([t, s]) => {
        setTrip(t)
        const p = (s.payments ?? []).find((x) => x.settlement_id === settlementId && x.direction === 'you_pay')
        setPayment(p ?? null)
        if (p && p.status !== 'not_yet') setStep('done')
      })
      .catch((e) => setError(e.message))
  }, [tripId, settlementId])

  const back = `/trips/${tripId}/me`

  if (error && payment === undefined) {
    return (
      <Page>
        <Header title="Settle" back={back} />
        <Main>
          <Notice title="Can't open this payment">{error}</Notice>
        </Main>
      </Page>
    )
  }
  if (payment === undefined || trip === undefined) {
    return (
      <Page>
        <Header title="Settle" back={back} />
        <Main>
          <Loading />
        </Main>
      </Page>
    )
  }
  if (!payment) {
    return (
      <Page>
        <Header title="Settle" back={back} />
        <Main>
          <Notice title="Nothing to settle here">This payment isn't one you owe on this trip.</Notice>
        </Main>
      </Page>
    )
  }

  const members = trip.members ?? []
  const idx = members.findIndex((m) => m.id === payment.member_id)
  const name = payment.name
  const amount = formatWholeRupees(payment.amount_rupees)

  async function saysPaid(how) {
    setBusy(how)
    setError(null)
    try {
      await markSaysPaid(payment.settlement_id, how)
      setPayment({ ...payment, status: 'says_paid', method: how })
      setStep('done')
    } catch (e) {
      setError(e.message)
    }
    setBusy(null)
  }

  return (
    <Page>
      <Header title={`Settle with ${name}`} back={back} />
      <Main className="flex flex-col gap-5">
        <Card className="flex items-center gap-4 p-5">
          <Avatar name={name} index={idx} size="size-12" />
          <div className="min-w-0 flex-1">
            <p className="text-[32px] leading-tight font-extrabold">{amount}</p>
            <p className="truncate text-muted">to {name}</p>
          </div>
          <PaymentStatus status={payment.status} method={payment.method} />
        </Card>

        {step === 'pick' && (
          <section className="flex flex-col gap-3" aria-labelledby="how-heading">
            <h2 id="how-heading" className="text-lg font-bold">
              How did you pay {name}?
            </h2>
            <p className="-mt-1 text-muted">
              Pay {amount} in your own UPI app or in cash, then tap how you paid. {name} confirms it.
            </p>
            <PrimaryButton onClick={() => saysPaid('upi')} disabled={Boolean(busy)}>
              {busy === 'upi' ? 'Saving…' : 'Paid by UPI'}
            </PrimaryButton>
            <SecondaryButton onClick={() => saysPaid('cash')} disabled={Boolean(busy)}>
              {busy === 'cash' ? 'Saving…' : 'Paid in cash'}
            </SecondaryButton>
            <QuietButton as={Link} to={back}>
              Not yet
            </QuietButton>
          </section>
        )}

        {step === 'done' && (
          <Card className="p-5">
            <p className="text-xl font-bold">
              {payment.status === 'confirmed' ? `${name} confirmed it. You're settled.` : `Marked as paid to ${name}`}
            </p>
            {payment.status !== 'confirmed' && (
              <p className="mt-1 text-muted">It shows as Settled once {name} taps Confirm.</p>
            )}
            <QuietButton as={Link} to={back} className="mt-4">
              Back to my share
            </QuietButton>
          </Card>
        )}

        {error && (
          <p role="alert" className="rounded-2xl bg-bubblegum px-4 py-3 font-semibold">
            {error}
          </p>
        )}

        <section aria-labelledby="next-heading">
          <h2 id="next-heading" className="mb-3 font-bold">
            What happens next
          </h2>
          <ol className="flex flex-col gap-3">
            {[
              <>You tap “Paid by UPI” or “Paid in cash”</>,
              <>{name} taps Confirm after checking</>,
              <>
                Your share shows as <PaymentStatus status="confirmed" />
              </>,
            ].map((t, i) => (
              <li key={i} className="flex items-center gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-card font-bold">{i + 1}</span>
                <span className="flex flex-wrap items-center gap-2">{t}</span>
              </li>
            ))}
          </ol>
        </section>
      </Main>
      <Footer>Evenly never holds your money. You pay in your own UPI app or in cash.</Footer>
    </Page>
  )
}
