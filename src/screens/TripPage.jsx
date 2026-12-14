import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '../lib/auth'
import {
  getTrip,
  shareLink,
  whatsAppUrl,
  closedWhatsAppUrl,
  formatClosedDate,
  formatRupees,
  formatTripDates,
  category,
  setBillParticipation,
  getNewPhoneRequests,
  decideNewPhone,
  getRevivedTrip,
} from '../lib/trips'
import { Page, Header, Main, PrimaryButton, SecondaryButton, QuietButton, Card, Avatar, Loading, Notice, Context, Footer, LockIcon } from '../components/ui'

export default function TripPage() {
  const { tripId } = useParams()
  const { user } = useAuth()
  const [trip, setTrip] = useState(undefined)
  const [error, setError] = useState(null)

  const load = useCallback(() => getTrip(tripId).then(setTrip).catch((e) => setError(e.message)), [tripId])
  useEffect(() => {
    load()
  }, [load])

  if (error || trip === null) {
    return (
      <Page>
        <Header title="Trip" />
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
        <Header title="Trip" />
        <Main>
          <Loading />
        </Main>
      </Page>
    )
  }

  const members = trip.members ?? []
  const bills = trip.bills ?? []
  const link = shareLink(trip.share_code)
  const me = members.find((m) => m.user_id === user.id)
  const starter = members.find((m) => m.is_starter)
  const closed = Boolean(trip.closed_at)
  const context = [
    starter ? `Started by ${starter.id === me?.id ? 'you' : starter.name}` : null,
    formatTripDates(trip.start_date, trip.end_date),
    `${members.length} ${members.length === 1 ? 'person' : 'people'}`,
    trip.closed_at ? `Closed ${formatClosedDate(trip.closed_at)}` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <Page>
      <Header title={trip.name} pill={closed ? 'Closed' : 'Open'} pillIcon={closed ? 'lock' : undefined} />
      <Main className="flex flex-col gap-6">
        <Context>{context}</Context>

        {me?.is_starter && <NewPhoneRequests tripId={trip.id} onChanged={load} />}

        {me && (
          <Link
            to={`/trips/${trip.id}/me`}
            className="flex items-center justify-between gap-3 rounded-3xl bg-butter p-5 active:opacity-90"
          >
            <span>
              <span className="block text-lg font-bold">My share</span>
              <span className="block text-sm">What you pay or get back, after netting</span>
            </span>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
              <path d="M9 5l7 7-7 7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
        )}

        <SecondaryButton
          as="a"
          href={closed ? closedWhatsAppUrl(trip.name, link) : whatsAppUrl(trip.name, link)}
          target="_blank"
          rel="noopener noreferrer"
        >
          <WhatsAppIcon />
          {closed ? 'Share on WhatsApp again' : 'Share trip link'}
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
                  <Avatar name={m.name} index={i} muted={!m.user_id} />
                  <span className="flex-1 truncate text-[17px] font-semibold">{m.name}</span>
                  <span className="shrink-0 text-sm text-muted">
                    {m.user_id === user.id
                      ? m.is_starter
                        ? 'You · started it'
                        : 'You'
                      : m.user_id
                        ? 'Joined'
                        : 'Not joined yet'}
                  </span>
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
            <ul className="flex flex-col gap-3">
              {bills.map((b) => (
                <BillRow key={b.id} bill={b} members={members} me={me} closed={closed} onChanged={load} />
              ))}
            </ul>
          )}
        </section>

        {me?.is_starter && !closed && (
          <QuietButton as={Link} to={`/trips/${trip.id}/close`}>
            <LockIcon size={18} />
            Close trip
          </QuietButton>
        )}

        {closed ? (
          <>
            <p className="rounded-2xl bg-card px-4 py-3 text-center text-muted">
              This trip is closed, so bills can't be added or changed. Settling still works.
            </p>
            {me && <GoAgain tripId={trip.id} />}
          </>
        ) : (
          <div className="sticky bottom-0 -mx-5 mt-auto bg-cream/95 px-5 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur">
            <PrimaryButton as={Link} to={`/trips/${trip.id}/bills/new`}>
              <span aria-hidden="true" className="text-2xl leading-none">+</span>
              Add bill
            </PrimaryButton>
          </div>
        )}
      </Main>
      <Footer>Each friend sees only their own share.</Footer>
    </Page>
  )
}

function BillRow({ bill, members, me, closed, onChanged }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const cat = category(bill.category)
  // Only this phone's own share comes back from the database; the count comes from the bill.
  const shares = bill.bill_shares ?? []
  const count = bill.share_count ?? 0
  const payer = members.find((m) => m.id === bill.paid_by_member_id)
  const payerName = payer ? (payer.id === me?.id ? 'You' : payer.name) : 'Someone'
  const iTicked = me && shares.some((s) => s.member_id === me.id)
  const myShare = me && shares.find((s) => s.member_id === me.id)

  let how
  const people = `${count} ${count === 1 ? 'person' : 'people'}`
  if (bill.is_open && closed && count === 0) how = 'Left out: nobody ticked it'
  else if (bill.is_open && closed) how = `Split between ${people} who ticked`
  else if (bill.is_open) how = `Open · ${count} ticked so far`
  else if (bill.split_type === 'manual') how = `Manual split · ${people}`
  else how = `Split equally · ${people}`

  async function toggle() {
    setBusy(true)
    setErr(null)
    try {
      await setBillParticipation(bill.id, !iTicked)
      await onChanged()
    } catch (e) {
      setErr(e.message)
    }
    setBusy(false)
  }

  return (
    <li>
      <Card className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className={`inline-block rounded-full px-3 py-0.5 text-sm font-semibold ${cat.className}`}>
              {cat.label}
            </span>
            <p className="mt-1.5 truncate text-[17px] font-bold">{bill.title}</p>
            <p className="text-sm text-muted">
              {payerName} paid · {how}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[19px] font-extrabold">{formatRupees(bill.amount_paise)}</p>
            {myShare && !bill.is_open && (
              <p className="text-sm text-muted">Your share {formatRupees(myShare.amount_paise)}</p>
            )}
            {myShare && bill.is_open && (
              <p className="text-sm text-muted">Your share so far {formatRupees(myShare.amount_paise)}</p>
            )}
          </div>
        </div>
        {bill.is_open && me && !closed && (
          <button
            type="button"
            role="checkbox"
            aria-checked={Boolean(iTicked)}
            onClick={toggle}
            disabled={busy}
            className={`mt-3 flex min-h-12 w-full items-center gap-3 rounded-2xl border-2 px-4 font-semibold disabled:opacity-60 ${
              iTicked ? 'border-charcoal bg-lime' : 'border-line bg-cream'
            }`}
          >
            <span
              aria-hidden="true"
              className={`grid size-6 place-items-center rounded-md border-2 border-charcoal ${iTicked ? 'bg-charcoal text-white' : 'bg-white'}`}
            >
              {iTicked && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                  <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </span>
            <span className="flex-1 text-left">I was part of this</span>
            <span className="text-sm">{iTicked ? 'Ticked' : 'Not ticked'}</span>
          </button>
        )}
        {err && <p role="alert" className="mt-2 text-sm font-semibold">{err}</p>}
      </Card>
    </li>
  )
}


function WhatsAppIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.8 11.9 11.9 0 004.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.5-.3z" />
    </svg>
  )
}

// Starter only: approve or decline "That's me, but on a new phone" requests.
function NewPhoneRequests({ tripId, onChanged }) {
  const [requests, setRequests] = useState([])
  const [busy, setBusy] = useState(null)
  const [err, setErr] = useState(null)

  const load = useCallback(() => getNewPhoneRequests(tripId).then(setRequests).catch(() => {}), [tripId])
  useEffect(() => {
    load()
  }, [load])

  async function decide(id, approve) {
    setBusy(id)
    setErr(null)
    try {
      await decideNewPhone(id, approve)
      await load()
      await onChanged()
    } catch (e) {
      setErr(e.message)
    }
    setBusy(null)
  }

  if (requests.length === 0) return null
  return (
    <section aria-label="New phone requests" className="flex flex-col gap-3">
      {requests.map((r) => (
        <Card key={r.id} className="border-2 border-charcoal p-5">
          <p className="text-lg font-bold">{r.name} on a new phone?</p>
          <p className="mt-1 text-muted">
            Someone opened the trip link and says they're {r.name} on a new phone. Approving moves {r.name}'s share to
            that phone, and the old phone loses access.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <PrimaryButton onClick={() => decide(r.id, true)} disabled={busy === r.id}>
              Approve
            </PrimaryButton>
            <QuietButton onClick={() => decide(r.id, false)} disabled={busy === r.id}>
              Decline
            </QuietButton>
          </div>
        </Card>
      ))}
      {err && (
        <p role="alert" className="font-semibold">
          {err}
        </p>
      )}
    </section>
  )
}

// On a closed trip: start a fresh trip with the same people, or a new one with a different group.
function GoAgain({ tripId }) {
  const [revived, setRevived] = useState(undefined)
  useEffect(() => {
    getRevivedTrip(tripId).then(setRevived)
  }, [tripId])
  if (revived === undefined) return null
  return (
    <section aria-labelledby="again-heading" className="flex flex-col gap-3">
      <h2 id="again-heading" className="text-lg font-bold">
        Next time
      </h2>
      {revived ? (
        <PrimaryButton as={Link} to={`/trips/${revived.id}`}>
          Open {revived.name}
        </PrimaryButton>
      ) : (
        <PrimaryButton as={Link} to={`/trips/${tripId}/again`}>
          Go again with this group
        </PrimaryButton>
      )}
      <QuietButton as={Link} to="/start">
        Start a new trip
      </QuietButton>
      <p className="text-center text-sm text-muted">
        {revived
          ? 'This group is already going again. Open payments stay here.'
          : '"Start a new trip" is for a different group.'}
      </p>
    </section>
  )
}
