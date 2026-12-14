import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '../lib/auth'
import { getTrip, getMyShare, category, formatRupees, formatWholeRupees, formatTripDates } from '../lib/trips'
import { Page, Header, Main, Card, Avatar, Loading, Notice, Context, Footer, QuietButton } from '../components/ui'

export default function MyShare() {
  const { tripId } = useParams()
  const { user } = useAuth()
  const [trip, setTrip] = useState(undefined)
  const [share, setShare] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    Promise.all([getTrip(tripId), getMyShare(tripId)])
      .then(([t, s]) => {
        setTrip(t)
        setShare(s)
      })
      .catch((e) => setError(e.message))
  }, [tripId])

  if (error || trip === null) {
    return (
      <Page>
        <Header title="My share" />
        <Main>
          <Notice title="Can't show your share">{error ?? "This trip doesn't exist, or this phone isn't part of it."}</Notice>
        </Main>
      </Page>
    )
  }
  if (trip === undefined || !share) {
    return (
      <Page>
        <Header title="My share" />
        <Main>
          <Loading label="Working out your share…" />
        </Main>
      </Page>
    )
  }

  const members = trip.members ?? []
  const me = members.find((m) => m.user_id === user.id)
  const indexOf = (id) => members.findIndex((m) => m.id === id)
  const memberOf = (id) => members.find((m) => m.id === id)
  const payments = share.payments ?? []
  const total = Math.abs(share.net_rupees)
  const mode = share.net_rupees < 0 ? 'owe' : share.net_rupees > 0 ? 'owed' : 'square'
  const people = payments.filter((p) => p.direction === (mode === 'owe' ? 'you_pay' : 'pays_you'))
  const single = people.length === 1 ? people[0] : null
  const friendCount = Math.max(members.length - 1, 0)
  const billWord = (n) => `${n} ${n === 1 ? 'bill' : 'bills'}`

  // "Why?" list: my own shares, and what I paid, on bills that count.
  const counted = (trip.bills ?? []).filter((b) => (b.share_count ?? 0) > 0)
  const myShares = counted
    .map((b) => ({ bill: b, share: (b.bill_shares ?? []).find((s) => s.member_id === me?.id) }))
    .filter((x) => x.share)
  const iPaid = counted.filter((b) => b.paid_by_member_id === me?.id)
  const sharesTotal = myShares.reduce((sum, x) => sum + x.share.amount_paise, 0)
  const paidTotal = iPaid.reduce((sum, b) => sum + b.amount_paise, 0)

  const context = [
    `You're in as ${me?.name ?? 'you'}`,
    formatTripDates(trip.start_date, trip.end_date),
    `${friendCount} ${friendCount === 1 ? 'friend' : 'friends'}`,
  ]
    .filter(Boolean)
    .join(' · ')

  let footer = 'Each friend sees only their own share.'
  if (single) footer = `Only you and ${single.name} can see this amount.`
  else if (people.length > 1) footer = 'Each amount is seen only by you and that person.'

  return (
    <Page>
      <Header title={trip.name} pill={trip.closed_at ? 'Closed' : 'Open'} pillIcon={trip.closed_at ? 'lock' : undefined} />
      <Main className="flex flex-col gap-5">
        <Context>{context}</Context>

        <section aria-label="Your total" className="rounded-[28px] bg-butter p-6">
          <p className="text-lg font-semibold">
            {mode === 'owe' ? 'Your share' : mode === 'owed' ? "You're owed" : "You're all square"}
          </p>
          <p className="mt-1 text-[56px] leading-none font-extrabold tracking-tight">{formatWholeRupees(total)}</p>
          {single && (
            <div className="mt-4 flex items-center gap-3">
              <Avatar name={single.name} index={indexOf(single.member_id)} muted={!memberOf(single.member_id)?.user_id} />
              <span className="text-xl font-bold">{mode === 'owe' ? `to ${single.name}` : `from ${single.name}`}</span>
            </div>
          )}
          {people.length > 1 && (
            <p className="mt-3 text-lg font-bold">
              {mode === 'owe' ? `split between ${people.length} people who paid` : `from ${people.length} people`}
            </p>
          )}
          {single?.status && single.status !== 'not_yet' && (
            <div className="mt-3">
              <PaymentStatus status={single.status} method={single.method} />
            </div>
          )}
          {single && (
            <p className="mt-3 text-[17px]">
              {mode === 'owe'
                ? `Netted across ${billWord(share.bill_count)}, so you settle with one person.`
                : `Netted across ${billWord(share.bill_count)}, so one person settles with you.`}
            </p>
          )}
          {mode === 'square' && (
            <p className="mt-3 text-[17px]">
              {share.bill_count > 0
                ? `Netted across ${billWord(share.bill_count)}. Nothing to pay, nothing to collect.`
                : 'No bills for you yet.'}
            </p>
          )}
        </section>

        {people.length > 1 && (
          <section aria-label={mode === 'owe' ? 'Who you pay' : 'Who pays you'} className="flex flex-col gap-3">
            {people.map((p) => (
              <Card key={p.member_id} className="flex items-center gap-4 p-5">
                <Avatar name={p.name} index={indexOf(p.member_id)} muted={!memberOf(p.member_id)?.user_id} />
                <div className="min-w-0 flex-1">
                  <p className="text-[24px] leading-tight font-extrabold">{formatWholeRupees(p.amount_rupees)}</p>
                  <p className="text-muted">
                    {p.direction === 'you_pay' ? `to ${p.name}` : `from ${p.name}`}
                    {p.bills?.length ? ` · ${p.bills.join(', ')}` : ''}
                  </p>
                </div>
                <PaymentStatus status={p.status} method={p.method} />
              </Card>
            ))}
            <p className="text-[15px] text-muted">
              Netted across {billWord(share.bill_count)}, so you settle with as few people as possible. Each one settles
              on its own.
            </p>
          </section>
        )}

        {(myShares.length > 0 || iPaid.length > 0) && (
          <Card className="p-5">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-lg font-bold">Why {formatWholeRupees(total)}?</h2>
              <span className="text-[15px] text-muted">{billWord(myShares.length)} you were in</span>
            </div>
            <ul className="mt-3 flex flex-col gap-3">
              {myShares.map(({ bill, share: s }) => {
                const c = category(bill.category)
                const how =
                  bill.split_type === 'manual'
                    ? 'your part'
                    : `${formatRupees(bill.amount_paise)} ÷ ${bill.share_count}`
                return (
                  <li key={bill.id} className="flex items-center gap-2">
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-sm font-semibold ${c.className}`}>
                      {c.label}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      {bill.title} · {how}
                    </span>
                    <span className="shrink-0 font-bold">{formatRupees(s.amount_paise)}</span>
                  </li>
                )
              })}
            </ul>
            {iPaid.length > 0 && (
              <>
                <p className="mt-5 font-bold">You paid</p>
                <ul className="mt-2 flex flex-col gap-2">
                  {iPaid.map((b) => (
                    <li key={b.id} className="flex items-center justify-between gap-2">
                      <span className="truncate">{b.title}</span>
                      <span className="shrink-0 font-bold">{formatRupees(b.amount_paise)}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 border-t border-line pt-3 text-sm text-muted">
                  Your shares {formatRupees(sharesTotal)} − you paid {formatRupees(paidTotal)}, rounded to whole rupees
                  and netted with the group.
                </p>
              </>
            )}
          </Card>
        )}

        <QuietButton as={Link} to={`/trips/${trip.id}`}>
          See the trip and all bills
        </QuietButton>
      </Main>
      <Footer>{footer}</Footer>
    </Page>
  )
}

// Status always in words; colour only backs it up.
function PaymentStatus({ status, method }) {
  if (!status || status === 'not_yet') return null
  const how = method === 'cash' ? 'cash' : method === 'upi' ? 'UPI' : null
  if (status === 'settled') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-lime px-3 py-1 text-sm font-semibold">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Settled{how ? ` · ${how}` : ''}
      </span>
    )
  }
  return (
    <span className="inline-flex shrink-0 rounded-full bg-white px-3 py-1 text-sm font-semibold">
      Says paid{how ? ` · ${how}` : ''}
    </span>
  )
}
