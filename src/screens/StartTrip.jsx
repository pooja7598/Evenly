import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { startTrip, SPLIT_OPTIONS, formatTripDates } from '../lib/trips'
import { Page, Header, Main, PrimaryButton, Card, Avatar, Footer, inputClass } from '../components/ui'
import { useFormErrors, errorProps, FieldError, Req, groupErrorClass } from '../lib/formErrors'

const clean = (name) => name.trim().replace(/\s+/g, ' ')
const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase()

export default function StartTrip() {
  const navigate = useNavigate()
  const [tripName, setTripName] = useState('')
  const [myName, setMyName] = useState(() => localStorage.getItem('evenly.myName') ?? '')
  const [friendDraft, setFriendDraft] = useState('')
  const [friends, setFriends] = useState([])
  const [split, setSplit] = useState(null) // nothing pre-selected: the person picks one
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const friendInput = useRef(null)
  const { errors, check, clear, field, flag } = useFormErrors()

  // "[Name] is already on the trip" if it matches you or a friend (ignoring capitals and spaces).
  function duplicateOf(name, others) {
    if (myName.trim() && same(name, myName)) return `${clean(name)} is already on the trip`
    if (others.some((f) => same(f, name))) return `${clean(name)} is already on the trip`
    return null
  }

  function addFriend() {
    const name = clean(friendDraft)
    if (!name) return
    const dup = duplicateOf(name, friends)
    if (dup) return flag('friends', dup)
    clear('friends')
    setFriends((f) => [...f, name])
    setFriendDraft('')
    friendInput.current?.focus()
  }

  function removeFriend(i) {
    setFriends((f) => f.filter((_, idx) => idx !== i))
  }

  async function onSave(e) {
    e.preventDefault()
    if (saving) return
    // A name still sitting in the box counts too, so it isn't lost. Empty boxes are ignored.
    const pending = clean(friendDraft)
    const allFriends = pending ? [...friends, pending] : friends
    let friendProblem = allFriends.length === 0 ? 'Add at least one friend' : null
    if (!friendProblem) {
      for (let i = 0; i < allFriends.length && !friendProblem; i++) {
        friendProblem = duplicateOf(allFriends[i], allFriends.slice(0, i))
      }
    }
    const ok = check([
      ['trip-name', clean(tripName) ? null : 'Give your trip a name'],
      ['start-date', startDate ? null : 'Pick when the trip is'],
      ['end-date', startDate && endDate && endDate < startDate ? "The end date can't be before the start" : null],
      ['my-name', clean(myName) ? null : 'Add your name'],
      ['friends', friendProblem],
      ['split', split ? null : 'Pick how you usually split'],
    ])
    if (!ok) return
    setSaving(true)
    setError(null)
    try {
      localStorage.setItem('evenly.myName', clean(myName))
      const tripId = await startTrip({
        tripName: clean(tripName),
        myName: clean(myName),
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

  const datesText = startDate && (!endDate || endDate >= startDate) ? formatTripDates(startDate, endDate || startDate) : null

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
            <legend className="mb-2 font-bold">
              When
              <Req />
            </legend>
            <div className="grid grid-cols-2 gap-2">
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
              {datesText ? `Shows on the trip as ${datesText}.` : 'For a one-day outing, pick the same day twice.'}
            </p>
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
                clear('my-name', 'friends')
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
              <Req />
            </label>
            <div className="flex gap-2">
              <input
                id="friend-name"
                ref={(el) => {
                  friendInput.current = el
                  field('friends')(el)
                }}
                className={inputClass}
                placeholder="Friend's name"
                value={friendDraft}
                onChange={(e) => {
                  clear('friends')
                  setFriendDraft(e.target.value)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addFriend()
                  }
                }}
                maxLength={40}
                autoComplete="off"
                enterKeyHint="done"
                aria-required="true"
                {...errorProps(errors, 'friends')}
              />
              <button
                type="button"
                onClick={addFriend}
                disabled={!clean(friendDraft)}
                className="min-h-14 shrink-0 rounded-2xl border-2 border-charcoal bg-card px-5 font-bold disabled:opacity-40"
              >
                Add
              </button>
            </div>
            <FieldError name="friends" errors={errors} />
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
                        onClick={() => {
                          clear('friends')
                          removeFriend(i)
                        }}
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

          <fieldset aria-describedby={errors.split ? 'split-error' : undefined}>
            <legend className="mb-3 font-bold">
              How do you usually split?
              <Req />
            </legend>
            <div ref={field('split')} className={`flex flex-col gap-2 ${errors.split ? groupErrorClass : ''}`}>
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
                      required
                      onChange={() => {
                        clear('split')
                        setSplit(opt.value)
                      }}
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
            <FieldError name="split" errors={errors} />
            <p className="mt-2 text-sm text-muted">You can change it for any bill later.</p>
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
