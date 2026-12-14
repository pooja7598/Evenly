import { useEffect, useState } from 'react'
import { getMyReminder, setMyReminder, downloadReminderIcs, formatDay } from '../lib/trips'
import { QuietButton, inputClass } from './ui'

// "Remind me to settle": Day 3 (default) / Pick a day / Never. Private to this phone's person.
export function ReminderPicker({ tripId, tripName }) {
  const [rem, setRem] = useState(undefined)
  const [picking, setPicking] = useState(false)
  const [draftDate, setDraftDate] = useState('')
  const [error, setError] = useState(null)

  const load = () => getMyReminder(tripId).then(setRem).catch(() => setRem(null))
  useEffect(() => {
    load()
  }, [tripId]) // eslint-disable-line react-hooks/exhaustive-deps

  async function choose(choice, date) {
    setError(null)
    try {
      await setMyReminder(tripId, choice, date)
      setPicking(false)
      await load()
    } catch (e) {
      setError(e.message)
    }
  }

  if (!rem) return null
  const today = new Date().toISOString().slice(0, 10)
  const chips = [
    { value: 'day3', label: 'Day 3', onClick: () => choose('day3') },
    { value: 'custom', label: rem.choice === 'custom' && rem.date ? formatDay(rem.date) : 'Pick a day', onClick: () => setPicking(true) },
    { value: 'never', label: 'Never', onClick: () => choose('never') },
  ]

  return (
    <section aria-labelledby="remind-heading">
      <h2 id="remind-heading" className="mb-3 text-lg font-bold">
        Remind me to settle
      </h2>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Remind me to settle">
        {chips.map((c) => {
          const on = rem.choice === c.value
          return (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={c.onClick}
              className={`min-h-14 rounded-full border-2 px-2 text-[17px] font-semibold ${
                on ? 'border-charcoal bg-bubblegum' : 'border-line bg-card'
              }`}
            >
              {c.label}
            </button>
          )
        })}
      </div>

      {picking && (
        <div className="mt-3 flex gap-2">
          <label htmlFor="remind-date" className="sr-only">
            Reminder day
          </label>
          <input
            id="remind-date"
            type="date"
            min={today}
            className={inputClass}
            value={draftDate}
            onChange={(e) => setDraftDate(e.target.value)}
          />
          <button
            type="button"
            disabled={!draftDate}
            onClick={() => choose('custom', draftDate)}
            className="min-h-14 shrink-0 rounded-2xl bg-vermilion px-5 font-bold text-white disabled:opacity-50"
          >
            Set
          </button>
        </div>
      )}

      <p className="mt-2 text-[15px] text-muted">
        A private note on your phone. Nobody else sees it.
        {rem.choice !== 'never' && rem.fires_on ? ` Evenly reminds you on ${formatDay(rem.fires_on)}.` : ''}
        {rem.choice === 'day3' && !rem.fires_on ? ' Day 3 counts from when the trip closes.' : ''}
      </p>

      {rem.choice !== 'never' && rem.fires_on && (
        <QuietButton
          className="mt-3"
          onClick={() =>
            downloadReminderIcs({ date: rem.fires_on, tripName, url: `${window.location.origin}/trips/${tripId}/me` })
          }
        >
          Add to my calendar
        </QuietButton>
      )}
      {error && (
        <p role="alert" className="mt-2 font-semibold">
          {error}
        </p>
      )}
    </section>
  )
}
