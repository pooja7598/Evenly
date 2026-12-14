import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '../lib/auth'
import { getTrip, closeTrip, closedMessage, closedWhatsAppUrl, shareLink, timeAgo } from '../lib/trips'
import { Page, Header, Main, Card, Loading, Notice, Context, Footer, PrimaryButton, QuietButton, LockIcon } from '../components/ui'

export default function CloseTrip() {
  const { tripId } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [trip, setTrip] = useState(undefined)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    getTrip(tripId).then(setTrip).catch((e) => setError(e.message))
  }, [tripId])

  const back = `/trips/${tripId}`

  if (trip === undefined && !error) {
    return (
      <Page>
        <Header title="Close the trip" back={back} />
        <Main>
          <Loading />
        </Main>
      </Page>
    )
  }

  const members = trip?.members ?? []
  const me = members.find((m) => m.user_id === user.id)
  if (!trip || !me?.is_starter || trip.closed_at) {
    return (
      <Page>
        <Header title="Close the trip" back={back} />
        <Main>
          <Notice title={trip?.closed_at ? 'This trip is already closed' : "You can't close this trip"}>
            {error ?? (trip?.closed_at ? 'Everyone can see their share and settle.' : 'Only the person who started it can close it.')}
          </Notice>
        </Main>
      </Page>
    )
  }

  const bills = trip.bills ?? []
  const payers = new Set(bills.map((b) => b.paid_by_member_id)).size
  const last = bills[0] // newest first
  const lastBy = last && members.find((m) => m.user_id === last.created_by)
  const waiting = bills.filter((b) => b.is_open && (b.share_count ?? 0) === 0)
  const link = shareLink(trip.share_code)

  async function onClose() {
    setBusy(true)
    setError(null)
    try {
      await closeTrip(trip.id)
      // Come back to the trip page, then hand over to WhatsApp.
      navigate(back, { replace: true })
      window.location.assign(closedWhatsAppUrl(trip.name, link))
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }

  return (
    <Page>
      <Header title="Close the trip" back={back} />
      <Main className="flex flex-col gap-5">
        <Context>{trip.name} · only you can close it</Context>

        <section className="rounded-[28px] bg-butter p-5">
          <p className="text-lg font-bold">Anything left to add?</p>
          <p className="mt-1 text-[17px]">
            {bills.length === 0
              ? 'No bills yet.'
              : `${bills.length} ${bills.length === 1 ? 'bill' : 'bills'} from ${payers} ${payers === 1 ? 'person' : 'people'}.` +
                (last ? ` Last one added by ${lastBy ? (lastBy.id === me.id ? 'you' : lastBy.name) : 'someone'}, ${timeAgo(last.created_at)}.` : '')}
          </p>
          <QuietButton as={Link} to={`/trips/${trip.id}/bills/new`} className="mt-4">
            Add one more bill
          </QuietButton>
        </section>

        {waiting.length > 0 && (
          <Card className="border-2 border-charcoal p-5">
            <p className="font-bold">
              {waiting.length} “Pick what you had” {waiting.length === 1 ? 'bill has' : 'bills have'} no ticks yet
            </p>
            <p className="mt-1 text-muted">
              {waiting.map((b) => b.title).join(', ')} will be left out of everyone's share if you close now.
            </p>
          </Card>
        )}

        <Card className="p-5">
          <p className="flex items-center gap-2 text-lg font-bold">
            <LockIcon size={18} />
            Closing locks every bill
          </p>
          <p className="mt-1 text-muted">
            Everyone gets their share. Bills, splits and members can't change after this. Settling still works, so
            everyone's number stays the same.
          </p>
        </Card>

        <section aria-labelledby="wa-heading">
          <h2 id="wa-heading" className="mb-2 font-bold">
            What the group will see on WhatsApp
          </h2>
          <p className="max-w-[90%] rounded-2xl rounded-tl-md bg-lime px-4 py-3 text-[17px] break-words">
            {closedMessage(trip.name, link)}
          </p>
          <p className="mt-2 text-[15px] text-muted">No amounts and no names. Each friend sees only their own share.</p>
        </section>

        {error && (
          <p role="alert" className="rounded-2xl bg-bubblegum px-4 py-3 font-semibold">
            Couldn't close the trip: {error}
          </p>
        )}

        <div className="mt-2 flex flex-col gap-2">
          <PrimaryButton onClick={onClose} disabled={busy}>
            {busy ? 'Closing…' : 'Close and share on WhatsApp'}
          </PrimaryButton>
          <QuietButton as={Link} to={back}>
            Not yet
          </QuietButton>
        </div>
      </Main>
      <Footer>The message opens in WhatsApp for you to send. Evenly posts nothing itself.</Footer>
    </Page>
  )
}
