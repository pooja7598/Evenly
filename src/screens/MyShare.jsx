import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '../lib/auth'
import { getTrip, getMyShare, category, formatRupees, formatWholeRupees, formatTripDates } from '../lib/trips'
import { Page, Header, Main, Card, Avatar, Loading, Notice, Context, Footer, QuietButton, PrimaryButton } from '../components/ui'
import { PaymentStatus } from '../components/Status'
import { Alerts } from '../components/Alerts'
import { ReminderPicker } from '../components/ReminderPicker'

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
  const closed = Boolean(trip.closed_at)
  const starter = members.find((m) => m.is_starter)
  const starterName = starter ? (starter.id === me?.id ? 'you' : starter.name) : 'the starter'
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

        <Alerts tripId={trip.id} />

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

        {single && mode === 'owe' && closed && single.status !== 'confirmed' && (
          <PrimaryButton as={Link} to={`/trips/${trip.id}/settle/${single.settlement_id}`}>
            {single.status === 'says_paid' ? `Waiting for ${single.name} to confirm` : `Settle with ${single.name}`}
          </PrimaryButton>
        )}
        {mode === 'owe' && !closed && (
          <p className="rounded-2xl bg-card px-4 py-3 text-muted">
            You can settle once {starterName} closes the trip, so the numbers can't move.
          </p>
        )}
        {mode === 'owed' && closed && (
          <Link
            to={`/trips/${trip.id}/back`}
            className="flex items-center justify-between gap-3 rounded-3xl border-2 border-charcoal bg-card p-5"
          >
            <span>
              <span className="block text-lg font-bold">Coming back to you</span>
              <span className="block text-sm text-muted">See who has paid and confirm what arrived</span>
            </span>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
              <path d="M9 5l7 7-7 7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
        )}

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
                {p.direction === 'you_pay' && closed && p.status === 'not_yet' ? (
                  <Link
                    to={`/trips/${trip.id}/settle/${p.settlement_id}`}
                    className="shrink-0 rounded-2xl bg-vermilion px-4 py-3 text-[16px] font-bold text-white"
                  >
                    Settle
                  </Link>
                ) : p.direction === 'you_pay' && closed && p.status === 'says_paid' ? (
                  <Link to={`/trips/${trip.id}/settle/${p.settlement_id}`} className="shrink-0">
                    <PaymentStatus status={p.status} method={p.method} />
                  </Link>
                ) : (
                  <PaymentStatus status={p.status} method={p.method} />
                )}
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
            <WhyBills items={myShares} />
            {iPaid.length > 0 && (
              <>
                <p className="mt-5 font-bold">You paid</p>
                <ul className="mt-2 flex flex-col gap-2">
                  {iPaid.map((b) => (
                    <li key={b.id} className="flex items-start justify-between gap-3">
                      <span className="min-w-0 break-words">{b.title}</span>
                      <span className="shrink-0 font-bold whitespace-nowrap">{formatRupees(b.amount_paise)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="mt-4 border-t border-line pt-3 text-sm text-muted">
              {iPaid.length > 0
                ? `Your shares ${formatRupees(sharesTotal)} − you paid ${formatRupees(paidTotal)}, rounded to whole rupees and netted with the group.`
                : `Your shares ${formatRupees(sharesTotal)}, rounded to whole rupees and netted with the group.`}
            </p>
          </Card>
        )}

        {mode === 'owe' && people.some((p) => p.status !== 'confirmed' && p.status !== 'says_paid') && (
          <ReminderPicker tripId={trip.id} tripName={trip.name} />
        )}

        <QuietButton as={Link} to={`/trips/${trip.id}`}>
          See the trip and all bills
        </QuietButton>
      </Main>
      <Footer>{footer}</Footer>
    </Page>
  )
}


const WHY_SHOWN = 3

// "Why ₹X?" bills: biggest part first, 3 shown, the rest behind "See all N bills".
// Two lines per bill so nothing is ever cut off.
function WhyBills({ items }) {
  const [open, setOpen] = useState(false)
  const sorted = [...items].sort(
    (a, b) => b.share.amount_paise - a.share.amount_paise || a.bill.created_at.localeCompare(b.bill.created_at),
  )
  const shown = open ? sorted : sorted.slice(0, WHY_SHOWN)
  const more = sorted.length > WHY_SHOWN
  return (
    <>
      <ul id="why-bills" className="mt-3 flex flex-col divide-y divide-line">
        {shown.map(({ bill, share }) => {
          const c = category(bill.category)
          const how = bill.split_type === 'manual' ? 'your part' : `${formatRupees(bill.amount_paise)} ÷ ${bill.share_count}`
          return (
            <li key={bill.id} className="py-3 first:pt-0">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0 font-bold break-words">{bill.title}</span>
                <span className="shrink-0 font-bold whitespace-nowrap">{formatRupees(share.amount_paise)}</span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                <span className={`rounded-full px-2.5 py-0.5 text-[13px] font-semibold ${c.className}`}>{c.label}</span>
                <span>{how}</span>
              </div>
            </li>
          )
        })}
      </ul>
      {more && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls="why-bills"
          aria-label={`Show all ${sorted.length} bills`}
          onClick={() => setOpen((v) => !v)}
          className="mt-1 flex min-h-11 items-center gap-1.5 font-semibold text-charcoal underline underline-offset-4"
        >
          {open ? 'Show less' : `See all ${sorted.length} bills`}
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className={open ? 'rotate-180' : ''}
          >
            <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
    </>
  )
}
