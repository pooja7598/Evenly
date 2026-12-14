import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { startTrip, SPLIT_OPTIONS } from '../lib/trips'
import { Page, Header, Main, PrimaryButton, Card, Avatar, Footer, inputClass } from '../components/ui'
import { useFormErrors, errorProps, FieldError, Req } from '../lib/formErrors'

export default function StartTrip() {
  const navigate = useNavigate()
  const [tripName, setTripName] = useState('')
  const [myName, setMyName] = useState(() => localStorage.getItem('evenly.myName') ?? '')
  const [friendDraft, setFriendDraft] = useState('')
  const [friends, setFriends] = useState([])
  const [split, setSplit] = useState('equal')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const friendInput = useRef(null)
  const { errors, check, clear, field } = useFormErrors()

  function addFriend() {
    const name = friendDraft.trim()
    if (!name) return
    setFriends((f) => [...f, name])
    setFriendDraft('')
    friendInput.current?.focus()
  }

  function removeFriend(i) {
    setFriends((f) => f.filter((_, idx) => idx !== i))
  }

  const pendingFriend = friendDraft.trim()
  const datesBad = Boolean(startDate && endDate && endDate < startDate)

  async function onSave(e) {
    e.preventDefault()
    if (saving) return
    const ok = check([
      ['trip-name', tripName.trim() ? null : 'Add a trip name'],
      ['end-date', datesBad ? 'The end date is before the start date' : null],
      ['my-name', myName.trim() ? null : 'Add your name'],
    ])
    if (!ok) return
    // A name still sitting in the box counts too, so it isn't lost.
    const allFriends = pendingFriend ? [...friends, pendingFriend] : friends
    setSaving(true)
    setError(null)
    try {
      localStorage.setItem('evenly.myName', myName.trim())
      const tripId = await startTrip({
        tripName: tripName.trim(),
        myName: myName.trim(),
        friendNames: allFriends,
        defaultSplit: split,
        startDate,
        endDate: endDate || startDate,
      })
      navigate(`/trips/${tripId}`, { replace: true })
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  return (
    <Page>
      <Header title="Start a trip" back="/" />
      <Main>
        <form onSubmit={onSave} noValidate className="flex flex-col gap-7">
          <div>
            <label htmlFor="trip-name" className="mb-2 block font-bold">
              Trip name
              <Req />
            </label>
            <input
              id="trip-name"
              ref={field('trip-name')}
              className={inputClass}
              placeholder="Goa weekend"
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

          <fieldset>
            <legend className="mb-2 font-bold">When</legend>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-sm text-muted">From</span>
                <input
                  type="date"
                  className={`${inputClass} px-3`}
                  value={startDate}
                  onChange={(e) => {
                    clear('end-date')
                    setStartDate(e.target.value)
                    if (!endDate || e.target.value > endDate) setEndDate(e.target.value)
                  }}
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
                  onChange={(e) => {
                    clear('end-date')
                    setEndDate(e.target.value)
                  }}
                  {...errorProps(errors, 'end-date')}
                />
              </label>
            </div>
            <FieldError name="end-date" errors={errors} />
            <p className="mt-2 text-sm text-muted">Optional. Skip it for a single night out.</p>
          </fieldset>

          <div>
            <label htmlFor="my-name" className="mb-2 block font-bold">
              Your name
              <Req />
            </label>
            <input
              id="my-name"
              ref={field('my-name')}
              className={inputClass}
              placeholder="What friends call you"
              value={myName}
              onChange={(e) => {
                clear('my-name')
                setMyName(e.target.value)
              }}
              maxLength={40}
              autoComplete="given-name"
              required
              {...errorProps(errors, 'my-name')}
            />
            <FieldError name="my-name" errors={errors} />
          </div>

          <div>
            <label htmlFor="friend-name" className="mb-2 block font-bold">
              Friends
            </label>
            <div className="flex gap-2">
              <input
                id="friend-name"
                ref={friendInput}
                className={inputClass}
                placeholder="Friend's name"
                value={friendDraft}
                onChange={(e) => setFriendDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addFriend()
                  }
                }}
                maxLength={40}
                autoComplete="off"
                enterKeyHint="done"
              />
              <button
                type="button"
                onClick={addFriend}
                disabled={!pendingFriend}
                className="min-h-14 shrink-0 rounded-2xl border-2 border-charcoal bg-card px-5 font-bold disabled:opacity-40"
              >
                Add
              </button>
            </div>
            <p className="mt-2 text-sm text-muted">Type one name at a time. Just names, no numbers.</p>
            {friends.length > 0 && (
              <ul className="mt-3 flex flex-col gap-2" aria-label="Friends added">
                {friends.map((name, i) => (
                  <li key={`${name}-${i}`}>
                    <Card className="flex items-center gap-3 rounded-2xl px-4 py-3">
                      <Avatar name={name} index={i + 1} />
                      <span className="flex-1 truncate text-[17px] font-semibold">{name}</span>
                      <button
                        type="button"
                        onClick={() => removeFriend(i)}
                        className="rounded-full px-3 py-2 text-sm font-semibold text-muted underline"
                        aria-label={`Remove ${name}`}
                      >
                        Remove
                      </button>
                    </Card>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <fieldset>
            <legend className="mb-1 font-bold">How do you usually split?</legend>
            <p className="mb-3 text-sm text-muted">The default for new bills. You can change it per bill.</p>
            <div className="flex flex-col gap-2">
              {SPLIT_OPTIONS.map((opt) => {
                const selected = split === opt.value
                return (
                  <label
                    key={opt.value}
                    className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 px-4 py-3 ${
                      selected ? 'border-charcoal bg-butter' : 'border-line bg-card'
                    }`}
                  >
                    <input
                      type="radio"
                      name="split"
                      value={opt.value}
                      checked={selected}
                      onChange={() => setSplit(opt.value)}
                      className="size-5 accent-charcoal"
                    />
                    <span className="flex-1">
                      <span className="block text-[17px] font-bold">{opt.label}</span>
                      <span className="block text-sm text-muted">{opt.hint}</span>
                    </span>
                    {selected && <span className="text-sm font-bold">Selected</span>}
                  </label>
                )
              })}
            </div>
          </fieldset>

          {error && (
            <p role="alert" className="rounded-2xl bg-bubblegum px-4 py-3 font-semibold">
              Couldn't save the trip: {error}
            </p>
          )}

          <PrimaryButton type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save trip'}
          </PrimaryButton>
        </form>
      </Main>
      <Footer>Friends join from a link. No signup, no phone numbers.</Footer>
    </Page>
  )
}
