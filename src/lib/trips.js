import { supabase } from './supabase'

export const SPLIT_OPTIONS = [
  { value: 'equal', label: 'Equal', hint: 'Everyone pays the same' },
  { value: 'manual', label: 'Manual', hint: 'Type each share yourself' },
  { value: 'items', label: 'Pick what you had', hint: 'Each friend ticks their items' },
]

export function splitLabel(value) {
  return SPLIT_OPTIONS.find((o) => o.value === value)?.label ?? value
}

// Trips this phone is a member of, newest first.
export async function listMyTrips(userId) {
  const { data, error } = await supabase
    .from('members')
    .select('id, name, is_starter, trip:trips(id, name, default_split, created_at, members(count))')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data
    .filter((m) => m.trip)
    .map((m) => ({
      ...m.trip,
      memberCount: m.trip.members?.[0]?.count ?? 0,
      myName: m.name,
      iStarted: m.is_starter,
    }))
}

// Creates the trip, its members and the "trip_started" event in one transaction.
export async function startTrip({ tripName, myName, friendNames, defaultSplit }) {
  const { data, error } = await supabase.rpc('start_trip', {
    p_trip_name: tripName,
    p_my_name: myName,
    p_friend_names: friendNames,
    p_default_split: defaultSplit,
  })
  if (error) throw error
  return data // trip id
}

export async function getTrip(tripId) {
  const { data, error } = await supabase
    .from('trips')
    .select('id, name, default_split, share_code, created_at, members(id, name, is_starter, user_id, position), bills(id, title, amount_paise, created_at)')
    .eq('id', tripId)
    .order('position', { referencedTable: 'members', ascending: true })
    .order('created_at', { referencedTable: 'bills', ascending: false })
    .maybeSingle()
  if (error) throw error
  return data
}

export function shareLink(shareCode) {
  return `${window.location.origin}/join/${shareCode}`
}

export function whatsAppUrl(tripName, link) {
  const text = `I've started ${tripName} on Evenly so nobody has to keep score. Tap to find your name: ${link}`
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

export function formatRupees(paise) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: paise % 100 === 0 ? 0 : 2,
  }).format(paise / 100)
}
