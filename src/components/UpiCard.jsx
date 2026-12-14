import { useEffect, useState } from 'react'
import { getMyUpi, setMyUpi } from '../lib/trips'
import { Card, PrimaryButton, QuietButton, inputClass } from './ui'

// Add or edit your own UPI ID, so friends who owe you can pay in two taps.
export function UpiCard() {
  const [upi, setUpi] = useState(undefined)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    getMyUpi()
      .then((v) => setUpi(v ?? null))
      .catch(() => setUpi(null))
  }, [])

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await setMyUpi(draft.trim())
      setUpi(draft.trim() || null)
      setEditing(false)
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  if (upi === undefined) return null

  return (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold">Your UPI ID</p>
          {!editing && <p className="truncate text-muted">{upi ?? 'Not added yet'}</p>}
        </div>
        {!editing && (
          <button
            type="button"
            className="shrink-0 font-semibold underline"
            onClick={() => {
              setDraft(upi ?? '')
              setEditing(true)
            }}
          >
            {upi ? 'Change' : 'Add'}
          </button>
        )}
      </div>
      {editing && (
        <form onSubmit={save} className="mt-3 flex flex-col gap-2">
          <label htmlFor="upi-id" className="sr-only">
            Your UPI ID
          </label>
          <input
            id="upi-id"
            className={inputClass}
            placeholder="yourname@okbank"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            inputMode="email"
          />
          {error && (
            <p role="alert" className="text-sm font-semibold">
              {error}
            </p>
          )}
          <PrimaryButton type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save UPI ID'}
          </PrimaryButton>
          <QuietButton type="button" onClick={() => setEditing(false)}>
            Cancel
          </QuietButton>
        </form>
      )}
      <p className="mt-2 text-sm text-muted">
        Used on all your trips. Only friends who owe you see it, so they can pay you in two taps.
      </p>
    </Card>
  )
}
