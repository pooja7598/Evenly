import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { useAuth } from '../lib/auth'
import { getTrip, getMyShare, category, formatRupees, formatWholeRupees } from '../lib/trips'
import { Page, Header, Main, Card, Avatar, Loading, Notice } from '../components/ui'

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

  const back = `/trips/${tripId}`

  if (error || trip === null) {
    return (
      <Page>
        <Header title="My share" back={back} />
        <Main>
          <Notice title="Can't show your share">{error ?? "This trip doesn't exist, or this phone isn't part of it."}</Notice>
        </Main>
      </Page>
    )
  }
  if (trip === undefined || !share) {
    return (
      <Page>
        <Header title="My share" back={back} />
        <Main>
          <Loading label="Working out your share…" />
        </Main>
      </Page>
    )
  }

  const members = trip.members ?? []
  const me = members.find((m) => m.user_id === user.id)
  const indexOf = (id) => members.findIndex((m) => m.id === id)
  const payments = share.payments ?? []
  const owe = payments.filter((p) => p.direction === 'you_pay')
  const owed = payments.filter((p) => p.direction === 'pays_you')
  const total = Math.abs(share.net_rupees)
  const mode = share.net_rupees < 0 ? 'owe' : share.net_rupees > 0 ? 'owed' : 'square'
  const people = mode === 'owe' ? owe : owed
  const friendCount = Math.max(members.length - 1, 0)

  // "Why?" breakdown: my own shares and what I paid, on bills that count.
  const counted = (trip.bills ?? []).filter((b) => (b.share_count ?? 0) > 0)
  const myShares = counted
    .map((b) => ({ bill: b, share: (b.bill_shares ?? []).find((s) => s.member_id === me?.id) }))
    .filter((x) => x.share)
  const iPaid = counted.filter((b) => b.paid_by_member_id === me?.id)
  const sharesTotal = myShares.reduce((sum, x) => sum + x.share.amount_paise, 0)
  const paidTotal = iPaid.reduce((sum, b) => sum + b.amount_paise, 0)

  const settleWith = people.length === 1 ? 'one person' : `${people.length} people`
  const onlyName = people.length === 1 ? people[0].name : null

  return (
    <Page>
      <Header title="My share" back={back} pill={trip.name} />
      <Main className="flex flex-col gap-5">
        <p className="-mt-1 text-muted">
          You're in as {me?.name ?? 'you'} · {friendCount} {friendCount === 1 ? 'friend' : 'friends'}
        </p>

        <section aria-label="Your total" className="rounded-[28px] bg-butter p-6">
          <p className="text-lg font-semibold">
            {mode === 'owe' ? 'Your share' : mode === 'owed' ? "You're owed" : "You're all square"}
          </p>
          <p className="mt-1 text-[56px] leading-none font-extrabold tracking-tight">{formatWholeRupees(total)}</p>
          {mode !== 'square' && (
            <div className="mt-4 flex items-center gap-3">
              {onlyName ? (
                <>
                  <Avatar name={onlyName} index={indexOf(people[0].member_id)} />
                  <span className="text-xl font-bold">
                    {mode === 'owe' ? `to ${onlyName}` : `from ${onlyName}`}
                  </span>
                </>
              ) : (
                <span className="text-xl font-bold">
                  {mode === 'owe' ? `to ${people.length} people` : `from ${people.length} people`}
                </span>
              )}
            </div>
          )}
          <p className="mt-3 text-[17px]">
            {mode === 'square'
              ? share.bill_count > 0
                ? `Netted across ${share.bill_count} ${share.bill_count === 1 ? 'bill' : 'bills'}. Nothing to pay, nothing to collect.`
                : 'No bills for you yet.'
              : `Netted across ${share.bill_count} ${share.bill_count === 1 ? 'bill' : 'bills'}, so you settle with ${settleWith}.`}
          </p>
        </section>

        {people.length > 0 && (
          <section aria-labelledby="who-heading">
            <h2 id="who-heading" className="sr-only">
              {mode === 'owe' ? 'Who you pay' : 'Who pays you'}
            </h2>
            <Card>
              <ul>
                {people.map((p) => (
                  <li key={p.member_id} className="flex items-center gap-3 border-b border-line px-5 py-4 last:border-b-0">
                    <Avatar name={p.name} index={indexOf(p.member_id)} />
                    <span className="min-w-0 flex-1 truncate text-[17px] font-semibold">{p.name}</span>
                    <span
                      className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${
                        p.direction === 'you_pay' ? 'bg-bubblegum' : 'bg-lime'
                      }`}
                    >
                      {p.direction === 'you_pay' ? 'You pay' : 'Pays you'}
                    </span>
                    <span className="w-20 shrink-0 text-right text-lg font-extrabold">
                      {formatWholeRupees(p.amount_rupees)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        )}

        {(myShares.length > 0 || iPaid.length > 0) && (
          <Card className="p-5">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-lg font-bold">Why {formatWholeRupees(total)}?</h2>
              <span className="text-sm text-muted">
                {myShares.length} {myShares.length === 1 ? 'bill' : 'bills'} you were in
              </span>
            </div>
            <ul className="mt-3 flex flex-col gap-3">
              {myShares.map(({ bill, share: s }) => {
                const c = category(bill.category)
                const how =
                  bill.split_type === 'manual'
                    ? `${formatRupees(bill.amount_paise)}, your part`
                    : `${formatRupees(bill.amount_paise)} ÷ ${bill.share_count}`
                return (
                  <li key={bill.id} className="flex items-start gap-3">
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${c.className}`}>{c.label}</span>
                        <span className="font-semibold">{bill.title}</span>
                      </span>
                      <span className="mt-0.5 block text-sm text-muted">{how}</span>
                    </span>
                    <span className="shrink-0 pt-0.5 font-bold">{formatRupees(s.amount_paise)}</span>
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
              </>
            )}
            <div className="mt-4 border-t border-line pt-3 text-sm text-muted">
              <p>
                Your shares {formatRupees(sharesTotal)} − you paid {formatRupees(paidTotal)}
                {' = '}
                {formatRupees(Math.abs(sharesTotal - paidTotal))} {sharesTotal >= paidTotal ? 'to pay' : 'to get back'}.
              </p>
              <p className="mt-1">Rounded to whole rupees and netted with the group, so you settle with as few people as possible.</p>
            </div>
          </Card>
        )}
      </Main>
      <footer className="border-t border-line px-5 py-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center text-muted">
        {onlyName
          ? `Only you and ${onlyName} can see this amount.`
          : 'Only you can see this page. Each friend sees only their own share.'}
      </footer>
    </Page>
  )
}
