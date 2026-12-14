import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { getMyAlerts, formatWholeRupees } from '../lib/trips'

// In-app banners: your own reminder (Butter Yellow) and nudges (Bubblegum Pink).
// Pass tripId to show only that trip's banners.
export function Alerts({ tripId }) {
  const [alerts, setAlerts] = useState([])
  useEffect(() => {
    getMyAlerts()
      .then(setAlerts)
      .catch(() => {})
  }, [])

  const shown = alerts.filter((a) => !tripId || a.trip_id === tripId)
  if (shown.length === 0) return null
  return (
    <div className="flex flex-col gap-3">
      {shown.map((a) =>
        a.kind === 'nudge' ? (
          <div key={`n-${a.settlement_id}`} role="status" className="rounded-3xl bg-bubblegum p-5">
            <p className="text-sm font-bold">Nudge from Evenly</p>
            <p className="mt-1 text-[17px]">{a.text}</p>
            {!tripId && <SettleLink tripId={a.trip_id} />}
          </div>
        ) : (
          <div key={`r-${a.trip_id}`} role="status" className="rounded-3xl bg-butter p-5">
            <p className="text-sm font-bold">Your reminder</p>
            <p className="mt-1 text-[17px]">
              Time to settle your {a.amount_rupees ? `${formatWholeRupees(a.amount_rupees)} ` : ''}share for {a.trip_name}.
              Two taps and you're done.
            </p>
            {!tripId && <SettleLink tripId={a.trip_id} />}
          </div>
        ),
      )}
    </div>
  )
}

function SettleLink({ tripId }) {
  return (
    <Link
      to={`/trips/${tripId}/me`}
      className="mt-3 inline-flex min-h-11 items-center rounded-2xl bg-white px-4 font-bold text-charcoal"
    >
      See my share
    </Link>
  )
}
