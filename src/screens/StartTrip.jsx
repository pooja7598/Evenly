import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { startTrip, SPLIT_OPTIONS } from '../lib/trips'
import { Page, Header, Main, PrimaryButton, Card, Avatar } from '../components/ui'

const inputClass =
  'w-full min-h-14 rounded-2xl border border-line bg-card px-4 text-[17px] text-charcoal placeholder:text-muted/70 focus:border-charcoal focus:outline-none'

export default function StartTrip() {
  const navigate = useNavigate()
  const [tripName, setTripName] = useState('')
  const [myName, setMyName] = useState(() => localStorage.getItem('evenly.myName') ?? '')
  const [friendDraft, setFriendDraft] = useState('')
  const [friends, setFriends] = useState([])
  const [split, setSplit] = useState('equal')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const friendInput = useRef(null)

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
  const canSave = tripName.trim() && myName.trim() && !saving

  async function onSave(e) {
    e.preventDefault()
    if (!canSave) return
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
        <form onSubmit={onSave} className="flex flex-col gap-7">
          <div>
            <label htmlFor="trip-name" className="mb-2 block font-bold">
              Trip name
            </label>
            <input
              id="trip-name"
              className={inputClass}
              placeholder="Goa weekend"
              value={tripName}
              onChange={(e) => setTripName(e.target.value)}
              maxLength={60}
              autoComplete="off"
              required
            />
          </div>

          <div>
            <label htmlFor="my-name" className="mb-2 block font-bold">
              Your name
            </label>
            <input
              id="my-name"
              className={inputClass}
              placeholder="What friends call you"
              value={myName}
              onChange={(e) => setMyName(e.target.value)}
              maxLength={40}
              autoComplete="given-name"
              required
            />
          </div>

          <div>
            <label htmlFor="friend-name" className="mb-1 block font-bold">
              Friends
            </label>
            <p className="mb-2 text-sm text-muted">Type one name at a time. Just names, no numbers.</p>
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

          <PrimaryButton type="submit" disabled={!canSave}>
            {saving ? 'Saving…' : 'Save trip'}
          </PrimaryButton>
        </form>
      </Main>
    </Page>
  )
}
