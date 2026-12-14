import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { getTrip, getMyShare, markSaysPaid, upiUrl, formatWholeRupees } from '../lib/trips'
import { Page, Header, Main, Card, Avatar, Loading, Notice, Footer, PrimaryButton, QuietButton } from '../components/ui'
import { PaymentStatus } from '../components/Status'

// Settle one payment you owe (wireframe page 2).
export default function Settle() {
  const { tripId, settlementId } = useParams()
  const [trip, setTrip] = useState(undefined)
  const [payment, setPayment] = useState(undefined)
  const [error, setError] = useState(null)
  // ask -> how -> (upi: check) -> done ; ask -> notyet
  const [step, setStep] = useState('ask')
  const [method, setMethod] = useState('upi')
  const [busy, setBusy] = useState(false)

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
  const upi = payment.upi_id
  const pay = upi && upiUrl({ upiId: upi, payeeName: name, amountRupees: payment.amount_rupees, tripName: trip.name })

  // A plain link to upi:// lets the phone hand over to the UPI app; we then ask if it went through.
  const upiButtonProps = { as: 'a', href: pay, onClick: () => setTimeout(() => setStep('check'), 300) }

  async function saysPaid(how) {
    setBusy(true)
    setError(null)
    try {
      await markSaysPaid(payment.settlement_id, how)
      setPayment({ ...payment, status: 'says_paid', method: how })
      setStep('done')
    } catch (e) {
      setError(e.message)
    }
    setBusy(false)
  }

  return (
    <Page>
      <Header title={`Settle with ${name}`} back={back} />
      <Main className="flex flex-col gap-5">
        <Card className="flex items-center gap-4 p-5">
          <Avatar name={name} index={idx} size="size-12" />
          <div className="min-w-0 flex-1">
            <p className="text-[32px] leading-tight font-extrabold">{amount}</p>
            <p className="truncate text-muted">
              to {name}
              {upi ? ` · ${upi}` : ''}
            </p>
          </div>
          <PaymentStatus status={payment.status} method={payment.method} />
        </Card>

        {step === 'ask' && (
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-bold">Have you paid {name}?</h2>
            <PrimaryButton onClick={() => setStep('how')}>Yes, I paid</PrimaryButton>
            <QuietButton onClick={() => setStep('notyet')}>Not yet</QuietButton>
          </section>
        )}

        {step === 'notyet' && (
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-bold">No rush</h2>
            <p className="text-muted">
              {pay
                ? `Pay ${amount} with UPI now, or come back once you've paid ${name} another way.`
                : `${name} hasn't added a UPI ID yet. Pay ${name} however suits you, then come back and tap “Yes, I paid”.`}
            </p>
            {pay && <PrimaryButton {...upiButtonProps}>Pay {amount} with UPI</PrimaryButton>}
            <QuietButton as={Link} to={back}>
              Back to my share
            </QuietButton>
          </section>
        )}

        {step === 'how' && (
          <section className="flex flex-col gap-3">
            <h2 className="text-lg font-bold">How did you pay?</h2>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="How did you pay?">
              {[
                ['upi', 'UPI'],
                ['cash', 'Cash'],
              ].map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={method === v}
                  onClick={() => setMethod(v)}
                  className={`min-h-14 rounded-2xl border-2 text-[18px] font-bold ${
                    method === v ? 'border-charcoal bg-butter' : 'border-line bg-card'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {method === 'cash' ? (
              <PrimaryButton onClick={() => saysPaid('cash')} disabled={busy}>
                {busy ? 'Saving…' : `I paid ${amount} in cash`}
              </PrimaryButton>
            ) : pay ? (
              <>
                <PrimaryButton {...upiButtonProps}>Pay {amount} with UPI</PrimaryButton>
                <QuietButton onClick={() => saysPaid('upi')} disabled={busy}>
                  I already paid by UPI
                </QuietButton>
              </>
            ) : (
              <>
                <p className="text-muted">{name} hasn't added a UPI ID, so pay from your own UPI app first.</p>
                <PrimaryButton onClick={() => saysPaid('upi')} disabled={busy}>
                  {busy ? 'Saving…' : `I paid ${amount} by UPI`}
                </PrimaryButton>
              </>
            )}
          </section>
        )}

        {step === 'check' && (
          <Card className="p-5">
            <p className="text-sm font-bold tracking-wide text-muted uppercase">Back from your UPI app</p>
            <p className="mt-1 text-xl font-bold">
              Did {amount} go to {name}?
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <PrimaryButton onClick={() => saysPaid('upi')} disabled={busy}>
                {busy ? 'Saving…' : 'Yes, it went through'}
              </PrimaryButton>
              <QuietButton {...upiButtonProps}>Not yet, open UPI again</QuietButton>
            </div>
          </Card>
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
              <>You tap “Yes, I paid”</>,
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
      <Footer>Evenly never holds your money. UPI opens in your own app.</Footer>
    </Page>
  )
}
