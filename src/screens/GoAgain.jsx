import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useAuth } from '../lib/auth'
import { getTrip, getRevivedTrip, reviveTrip, formatTripDates } from '../lib/trips'
import { Page, Header, Main, PrimaryButton, Card, Avatar, Loading, Notice, Context, Footer, inputClass } from '../components/ui'
import { useFormErrors, errorProps, FieldError, Req } from '../lib/formErrors'

// "Go again with this group": a fresh trip with the same people. Names that were
// claimed stay claimed. No bills or balances carry over.
export default function GoAgain() {
  const { tripId } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [trip, setTrip] = useState(undefined)
  const [loadError, setLoadError] = useState(null)
  const [tripName, setTripName] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const { errors, check, clear, field } = useFormErrors()

  useEffect(() => {
    Promise.all([getTrip(tripId), getRevivedTrip(tripId)])
      .then(([t, revived]) => {
        // Someone already went again from this trip: go straight there.
        if (revived) return navigate(`/trips/${revived.id}`, { replace: true })
        setTrip(t)
        if (t) setTripName(t.name)
      })
      .catch((e) => setLoadError(e.message))
  }, [tripId, navigate])

  const back = `/trips/${tripId}`
  if (loadError || trip === null) {
    return (
      <Page>
        <Header title="Go again" back={back} />
        <Main>
          <Notice title="Can't open this trip">{loadError ?? "It doesn't exist, or this phone isn't part of it."}</Notice>
        </Main>
      </Page>
    )
  }
  if (trip === undefined) {
    return (
      <Page>
        <Header title="Go again" back={back} />
        <Main>
          <Loading />
        </Main>
      </Page>
    )
  }
  if (!trip.closed_at) {
    return (
      <Page>
        <Header title="Go again" back={back} />
        <Main>
          <Notice title="This trip is still open">Close it first. Then you can go again with the same group.</Notice>
        </Main>
      </Page>
    )
  }

  const members = trip.members ?? []
  const datesBad = Boolean(startDate && endDate && endDate < startDate)

  async function onSave(e) {
    e.preventDefault()
    if (saving) return
    const ok = check([
      ['trip-name', tripName.trim() ? null : 'Give your trip a name'],
      ['start-date', startDate ? null : 'Pick when the trip is'],
      ['end-date', datesBad ? "The end date can't be before the start" : null],
    ])
    if (!ok) return
    setSaving(true)
    setError(null)
    try {
      const id = await reviveTrip(trip.id, { tripName: tripName.trim(), startDate, endDate: endDate || startDate })
      navigate(`/trips/${id}`, { replace: true })
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  return (
    <Page>
      <Header title="Go again" back={back} />
      <Main>
        <form onSubmit={onSave} noValidate className="flex flex-col gap-7">
          <Context>Same group as {trip.name}</Context>

          <div>
            <label htmlFor="trip-name" className="mb-2 block font-bold">
              Trip name
              <Req />
            </label>
            <input
              id="trip-name"
              ref={field('trip-name')}
              className={inputClass}
              value={tripName}
              onChange={(e) => {
                clear('trip-name')
                setTripName(e.target.value)
              }}
              maxLength={60}
              autoComplete="off"
              required
              {...errorProps(errors, 'trip-name')}
            />
            <FieldError name="trip-name" errors={errors} />
          </div>

          <div>
            <p className="mb-2 font-bold">
              When
              <Req />
            </p>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-sm text-muted">From</span>
                <input
                  type="date"
                  ref={field('start-date')}
                  className={`${inputClass} px-3`}
                  value={startDate}
                  required
                  onChange={(e) => {
                    const v = e.target.value
                    clear('start-date', 'end-date')
                    setStartDate(v)
                    // The end date follows the start date (a one-day outing) unless it's already later.
                    if (!endDate || endDate < v || endDate === startDate) setEndDate(v)
                  }}
                  {...errorProps(errors, 'start-date')}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm text-muted">To</span>
                <input
                  type="date"
                  ref={field('end-date')}
                  className={`${inputClass} px-3`}
                  value={endDate}
                  min={startDate || undefined}
                  required
                  onChange={(e) => {
                    clear('end-date')
                    setEndDate(e.target.value)
                  }}
                  {...errorProps(errors, 'end-date')}
                />
              </label>
            </div>
            <FieldError name="start-date" errors={errors} />
            <FieldError name="end-date" errors={errors} />
            <p className="mt-2 text-sm text-muted">
              {startDate && !datesBad
                ? `Shows on the trip as ${formatTripDates(startDate, endDate || startDate)}.`
                : 'New dates for this trip. For a one-day outing, pick the same day twice.'}
            </p>
          </div>

          <section aria-labelledby="who-heading">
            <h2 id="who-heading" className="mb-3 font-bold">
              Who's coming
            </h2>
            <Card>
              <ul>
                {members.map((m, i) => (
                  <li key={m.id} className="flex items-center gap-3 border-b border-line px-5 py-3 last:border-b-0">
                    <Avatar name={m.name} index={i} muted={!m.user_id} />
                    <span className="flex-1 truncate text-[17px] font-semibold">{m.name}</span>
                    <span className="shrink-0 text-sm text-muted">
                      {m.user_id === user.id ? 'You · starts it' : m.user_id ? 'Already in' : 'Not joined yet'}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
            <p className="mt-2 text-sm text-muted">Anyone who joined {trip.name} is already in, so they don't pick their name again.</p>
          </section>

          <div className="rounded-3xl bg-lime p-5">
            <p className="font-bold">Starts fresh</p>
            <p className="mt-1">
              No bills and no balances come with you. Anything still unsettled stays on {trip.name}, between the two
              people in each payment.
            </p>
          </div>

          {error && (
            <p role="alert" className="rounded-2xl bg-bubblegum px-4 py-3 font-semibold">
              Couldn't start the trip: {error}
            </p>
          )}

          <PrimaryButton type="submit" disabled={saving}>
            {saving ? 'Starting…' : 'Start the trip'}
          </PrimaryButton>
        </form>
      </Main>
      <Footer>Same friends, fresh start. Nothing carries over.</Footer>
    </Page>
  )
}
