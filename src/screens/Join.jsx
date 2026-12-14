import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { getTripForClaim, claimMember, requestNewPhone, formatTripDates } from '../lib/trips'
import {
  Page,
  Header,
  Main,
  Card,
  Avatar,
  Loading,
  Notice,
  Footer,
  PrimaryButton,
  QuietButton,
  TripIcon,
} from '../components/ui'

// "Which one are you?" — opened from the shared trip link.
export default function Join() {
  const { code } = useParams()
  const navigate = useNavigate()
  const [trip, setTrip] = useState(undefined)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [newPhoneMode, setNewPhoneMode] = useState(false)
  const [confirming, setConfirming] = useState(null) // member for a new-phone request

  const load = useCallback(
    () =>
      getTripForClaim(code)
        .then((t) => {
          if (t?.my_member_id) navigate(`/trips/${t.trip_id}/me`, { replace: true })
          else setTrip(t)
        })
        .catch((e) => setError(e.message)),
    [code, navigate],
  )

  useEffect(() => {
    load()
  }, [load])

  const pending = trip?.my_pending_request?.status === 'pending' ? trip.my_pending_request : null
  const declined = trip?.my_pending_request?.status === 'declined' ? trip.my_pending_request : null

  // While waiting for approval, check every 10 seconds.
  useEffect(() => {
    if (!pending) return
    const t = setInterval(load, 10000)
    return () => clearInterval(t)
  }, [pending, load])

  async function claim(member) {
    setBusy(true)
    setError(null)
    try {
      const tripId = await claimMember(code, member.id)
      navigate(`/trips/${tripId}/me`, { replace: true })
    } catch (e) {
      setError(e.message)
      setBusy(false)
      load()
    }
  }

  async function askStarter(member) {
    setBusy(true)
    setError(null)
    try {
      await requestNewPhone(code, member.id)
      setConfirming(null)
      setNewPhoneMode(false)
      await load()
    } catch (e) {
      setError(e.message)
    }
    setBusy(false)
  }

  if (trip === undefined && !error) {
    return (
      <Page>
        <Header title="Which one are you?" pill="No signup" />
        <Main>
          <Loading />
        </Main>
      </Page>
    )
  }
  if (!trip) {
    return (
      <Page>
        <Header title="Which one are you?" pill="No signup" />
        <Main className="flex flex-col gap-4">
          <Notice title="This link doesn't open a trip">
            {error ?? 'Check you have the whole link, or ask the friend who sent it to share it again.'}
          </Notice>
          <QuietButton as={Link} to="/">
            Go to my trips
          </QuietButton>
        </Main>
        <Footer>Works in your browser. Nothing to install.</Footer>
      </Page>
    )
  }

  const members = trip.members ?? []
  const starter = trip.started_by ?? 'the trip starter'
  const friendCount = Math.max(members.length - 1, 0)
  const pendingName = pending && members.find((m) => m.id === pending.member_id)?.name
  const declinedName = declined && members.find((m) => m.id === declined.member_id)?.name
  const sub = [`Started by ${starter}`, formatTripDates(trip.start_date, trip.end_date), `${friendCount} friends`]
    .filter(Boolean)
    .join(' · ')

  return (
    <Page>
      <Header title="Which one are you?" pill="No signup" />
      <Main className="flex flex-col gap-5">
        <div className="flex items-center gap-3">
          <TripIcon />
          <div className="min-w-0">
            <p className="truncate text-xl font-bold">{trip.name}</p>
            <p className="text-muted">{sub}</p>
          </div>
        </div>

        {pending ? (
          <Card className="p-5">
            <p className="text-lg font-bold">Waiting for {starter} to approve</p>
            <p className="mt-1 text-muted">
              You asked to be {pendingName} on this phone. Once {starter} approves, your share opens here.
            </p>
            <QuietButton className="mt-4" onClick={load}>
              Check again
            </QuietButton>
          </Card>
        ) : confirming ? (
          <Card className="p-5">
            <p className="text-lg font-bold">Move {confirming.name} to this phone?</p>
            <p className="mt-1 text-muted">
              {starter} will be asked to approve. Once they do, {confirming.name}'s share opens on this phone and the
              old phone loses access.
            </p>
            <PrimaryButton className="mt-4" onClick={() => askStarter(confirming)} disabled={busy}>
              {busy ? 'Asking…' : `Ask ${starter} to approve`}
            </PrimaryButton>
            <QuietButton className="mt-2" onClick={() => setConfirming(null)} disabled={busy}>
              Not me
            </QuietButton>
          </Card>
        ) : (
          <>
            <p className="text-[17px]">
              {newPhoneMode
                ? 'Which name was yours on your old phone?'
                : "Tap your name to see your share. You'll only ever see your own."}
            </p>
            {declinedName && !newPhoneMode && (
              <p role="status" className="rounded-2xl bg-card px-4 py-3">
                {starter} didn't approve moving {declinedName} to this phone. Pick your name, or ask {starter}.
              </p>
            )}
            <Card>
              <ul>
                {members.map((m, i) => {
                  const pickable = newPhoneMode ? m.claimed : !m.claimed
                  return (
                    <li key={m.id} className="border-b border-line last:border-b-0">
                      <button
                        type="button"
                        disabled={!pickable || busy}
                        onClick={() => (newPhoneMode ? setConfirming(m) : claim(m))}
                        className="flex min-h-16 w-full items-center gap-3 px-5 py-3 text-left disabled:cursor-default"
                      >
                        <Avatar name={m.name} index={i} muted={!m.claimed} />
                        <span className={`flex-1 truncate text-[18px] ${pickable ? 'font-semibold' : 'text-muted'}`}>
                          {m.name}
                        </span>
                        {m.claimed && !newPhoneMode ? (
                          <span className="text-sm text-muted">Claimed</span>
                        ) : pickable ? (
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="text-muted">
                            <path d="M9 5l7 7-7 7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        ) : (
                          <span className="text-sm text-muted">Not claimed</span>
                        )}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </Card>

            {error && (
              <p role="alert" className="rounded-2xl bg-bubblegum px-4 py-3 font-semibold">
                {error}
              </p>
            )}

            <p className="text-[15px] text-muted">
              {newPhoneMode
                ? `${starter} gets asked to approve before anything changes.`
                : `Names already taken can't be picked again. Not on the list? Ask ${starter} to add you.`}
            </p>
            <button
              type="button"
              onClick={() => setNewPhoneMode((v) => !v)}
              className="self-start text-[15px] font-semibold underline"
            >
              {newPhoneMode ? 'Back to all names' : "That's me, but on a new phone"}
            </button>
          </>
        )}
      </Main>
      <Footer>Works in your browser. Nothing to install.</Footer>
    </Page>
  )
}
