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
    .select('id, name, is_starter, trip:trips(id, name, default_split, start_date, end_date, closed_at, created_at, members(count))')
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
export async function startTrip({ tripName, myName, friendNames, defaultSplit, startDate, endDate }) {
  const { data, error } = await supabase.rpc('start_trip', {
    p_trip_name: tripName,
    p_my_name: myName,
    p_friend_names: friendNames,
    p_default_split: defaultSplit,
    p_start_date: startDate || null,
    p_end_date: endDate || null,
  })
  if (error) throw error
  return data // trip id
}

export async function getTrip(tripId) {
  const { data, error } = await supabase
    .from('trips')
    .select('id, name, default_split, share_code, start_date, end_date, closed_at, created_at, members(id, name, is_starter, user_id, position), bills(id, title, amount_paise, paid_by_member_id, category, split_type, is_open, share_count, created_by, created_at, bill_shares(member_id, amount_paise))')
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

// Sent when the trip closes. Names no amounts.
export function closedMessage(tripName, link) {
  return `${tripName} is closed on Evenly. Tap to see your share and settle in two taps: ${link}`
}

export function closedWhatsAppUrl(tripName, link) {
  return `https://wa.me/?text=${encodeURIComponent(closedMessage(tripName, link))}`
}

export async function closeTrip(tripId) {
  const { data, error } = await supabase.rpc('close_trip', { p_trip_id: tripId })
  if (error) throw error
  return data
}

export function timeAgo(iso) {
  const secs = (Date.now() - new Date(iso).getTime()) / 1000
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  if (secs < 60) return 'just now'
  if (secs < 3600) return rtf.format(-Math.round(secs / 60), 'minute')
  if (secs < 86400) return rtf.format(-Math.round(secs / 3600), 'hour')
  return rtf.format(-Math.round(secs / 86400), 'day')
}

export function formatClosedDate(iso) {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

export function formatRupees(paise) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: paise % 100 === 0 ? 0 : 2,
  }).format(paise / 100)
}

// Category colours: every pill shows the word too, never colour alone.
export const CATEGORIES = [
  { value: 'travel', label: 'Travel', className: 'bg-lavender text-white' },
  { value: 'food_dining', label: 'Food & Dining', className: 'bg-butter text-charcoal' },
  { value: 'shopping', label: 'Shopping', className: 'bg-bubblegum text-charcoal' },
  { value: 'home_bills', label: 'Home & Bills', className: 'bg-lime text-charcoal' },
  { value: 'entertainment', label: 'Entertainment', className: 'bg-peach text-charcoal' },
  { value: 'transport', label: 'Transport', className: 'bg-teal text-charcoal' },
]

export function category(value) {
  return CATEGORIES.find((c) => c.value === value) ?? { value, label: value, className: 'bg-line text-charcoal' }
}

// "1,234.50" or "1234.5" -> 123450 paise. Returns null if not a valid amount.
export function parseRupees(text) {
  const clean = String(text ?? '').replace(/[,\s₹]/g, '')
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) return null
  const [whole, frac = ''] = clean.split('.')
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'))
}

// Splits paise equally; the first people in the list get the leftover paise
// (matches the database's split).
export function splitEqually(totalPaise, count) {
  if (!count) return []
  const base = Math.floor(totalPaise / count)
  const extra = totalPaise % count
  return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0))
}

export async function addBill({ tripId, title, amountPaise, paidByMemberId, category, splitType, shares, method = 'form' }) {
  const { data, error } = await supabase.rpc('add_bill', {
    p_trip_id: tripId,
    p_title: title,
    p_amount_paise: amountPaise,
    p_paid_by_member_id: paidByMemberId,
    p_category: category,
    p_split_type: splitType,
    p_shares: shares,
    p_method: method,
  })
  if (error) throw error
  return data
}

export async function setBillParticipation(billId, isIn) {
  const { error } = await supabase.rpc('set_bill_participation', { p_bill_id: billId, p_in: isIn })
  if (error) throw error
}

// Netting runs in the database; this returns only this phone's own payments.
export async function getMyShare(tripId) {
  const { data, error } = await supabase.rpc('get_my_share', { p_trip_id: tripId })
  if (error) throw error
  return data
}

export function formatWholeRupees(rupees) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(rupees)
}

// "2026-11-12", "2026-11-14" -> "12–14 Nov". Returns null when there are no dates.
export function formatTripDates(start, end) {
  if (!start) return null
  const a = new Date(`${start}T00:00:00Z`)
  const b = new Date(`${end || start}T00:00:00Z`)
  const day = (d) => d.getUTCDate()
  const mon = (d) => d.toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' })
  const thisYear = new Date().getUTCFullYear()
  const yr = (d) => (a.getUTCFullYear() !== b.getUTCFullYear() || d.getUTCFullYear() !== thisYear ? ` ${d.getUTCFullYear()}` : '')
  if (a.getTime() === b.getTime()) return `${day(a)} ${mon(a)}${yr(a)}`
  if (a.getUTCMonth() === b.getUTCMonth() && a.getUTCFullYear() === b.getUTCFullYear()) return `${day(a)}–${day(b)} ${mon(b)}${yr(b)}`
  return `${day(a)} ${mon(a)}${a.getUTCFullYear() !== b.getUTCFullYear() ? ` ${a.getUTCFullYear()}` : ''} – ${day(b)} ${mon(b)}${yr(b)}`
}

// ---------- Claim your name ----------
export async function getTripForClaim(code) {
  const { data, error } = await supabase.rpc('get_trip_for_claim', { p_share_code: code })
  if (error) throw error
  return data // null if the link doesn't match a trip
}

export async function claimMember(code, memberId) {
  const { data, error } = await supabase.rpc('claim_member', { p_share_code: code, p_member_id: memberId })
  if (error) throw error
  return data // trip id
}

export async function requestNewPhone(code, memberId) {
  const { error } = await supabase.rpc('request_new_phone', { p_share_code: code, p_member_id: memberId })
  if (error) throw error
}

export async function getNewPhoneRequests(tripId) {
  const { data, error } = await supabase.rpc('get_new_phone_requests', { p_trip_id: tripId })
  if (error) throw error
  return data ?? []
}

export async function decideNewPhone(requestId, approve) {
  const { error } = await supabase.rpc('decide_new_phone', { p_request_id: requestId, p_approve: approve })
  if (error) throw error
}

// ---------- Settling ----------
export async function getMyUpi() {
  const { data, error } = await supabase.rpc('get_my_upi')
  if (error) throw error
  return data
}

export async function setMyUpi(upiId) {
  const { error } = await supabase.rpc('set_my_upi', { p_upi_id: upiId })
  if (error) throw error
}

export async function markSaysPaid(settlementId, method) {
  const { error } = await supabase.rpc('mark_says_paid', { p_settlement_id: settlementId, p_method: method })
  if (error) throw error
}

export async function confirmSettlement(settlementId) {
  const { error } = await supabase.rpc('confirm_settlement', { p_settlement_id: settlementId })
  if (error) throw error
}

export async function getComingBack(tripId) {
  const { data, error } = await supabase.rpc('get_coming_back', { p_trip_id: tripId })
  if (error) throw error
  return data
}

// upi://pay?pa=<UPI ID>&pn=<payee name>&am=<amount>&cu=INR&tn=Evenly <trip>
export function upiUrl({ upiId, payeeName, amountRupees, tripName }) {
  const q = new URLSearchParams({
    pa: upiId,
    pn: payeeName,
    am: String(amountRupees),
    cu: 'INR',
    tn: `Evenly ${tripName}`,
  })
  return `upi://pay?${q.toString().replace(/\+/g, '%20')}`
}

export function methodLabel(method) {
  return method === 'cash' ? 'cash' : method === 'upi' ? 'UPI' : null
}

// ---------- Reminders and nudges ----------
export async function getMyReminder(tripId) {
  const { data, error } = await supabase.rpc('get_my_reminder', { p_trip_id: tripId })
  if (error) throw error
  return data
}

export async function setMyReminder(tripId, choice, date) {
  const { error } = await supabase.rpc('set_my_reminder', { p_trip_id: tripId, p_choice: choice, p_date: date || null })
  if (error) throw error
}

export async function getMyAlerts() {
  const { data, error } = await supabase.rpc('get_my_alerts')
  if (error) throw error
  return data ?? []
}

export async function sendNudge(settlementId) {
  const { data, error } = await supabase.rpc('send_nudge', { p_settlement_id: settlementId })
  if (error) throw error
  return data // the nudge text
}

export function whatsAppTextUrl(text) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

export function formatDay(isoDate) {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

// Downloads an all-day calendar event (with a 10 am alert) for the reminder day.
export function downloadReminderIcs({ date, tripName, url }) {
  const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\n/g, '\\n')
  const d = date.replace(/-/g, '')
  const next = new Date(`${date}T00:00:00Z`)
  next.setUTCDate(next.getUTCDate() + 1)
  const end = next.toISOString().slice(0, 10).replace(/-/g, '')
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  const summary = `Settle your ${tripName} share on Evenly`
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Evenly//Reminder//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${crypto.randomUUID()}@evenly`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${d}`,
    `DTEND;VALUE=DATE:${end}`,
    `SUMMARY:${esc(summary)}`,
    `DESCRIPTION:${esc(`Open Evenly to settle in two taps: ${url}`)}`,
    `URL:${url}`,
    'BEGIN:VALARM',
    'TRIGGER:PT10H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(summary)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n')
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `evenly-reminder-${d}.ics`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

// Add bill with AI: sends the typed line to our Vercel function (/api/parse-bill),
// which holds the Gemini key. Gives up after 5 seconds.
export async function parseBillWithAi(tripId, text, { timeoutMs = 5000 } = {}) {
  const { data } = await supabase.auth.getSession()
  const token = data?.session?.access_token
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const started = Date.now()
  try {
    const r = await fetch('/api/parse-bill', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` },
      body: JSON.stringify({ trip_id: tripId, text }),
      signal: controller.signal,
    })
    const body = await r.json().catch(() => ({}))
    if (!r.ok || !body.ok) return { ok: false, reason: body.reason || body.error || `http_${r.status}`, ms: Date.now() - started }
    return { ok: true, result: body.result, ms: Date.now() - started }
  } catch (e) {
    return { ok: false, reason: e?.name === 'AbortError' ? 'timeout' : 'network', ms: Date.now() - started }
  } finally {
    clearTimeout(timer)
  }
}

// Logs ai_field_edited / ai_fallback / ai_read. Never blocks the screen.
export function logAiEvent(tripId, type, props = {}) {
  supabase
    .rpc('log_ai_event', { p_trip_id: tripId, p_type: type, p_props: props })
    .then(({ error }) => error && console.warn('log_ai_event', error.message))
}

// Rough local reading of a typed line, used only when the AI fails:
// the first number is the amount; a name (or its first 4 letters) before
// "paid"/"ne" is the payer; a few common words give the title and category.
const GUESS_WORDS = [
  [/\b(petrol|diesel|fuel|cab|taxi|auto|uber|ola|toll|parking)\b/, 'transport'],
  [/\b(dinner|lunch|breakfast|chai|coffee|snacks?|drinks?|food|biryani|pizza)\b/, 'food_dining'],
  [/\b(hotel|stay|airbnb|flight|train|bus|tickets?)\b/, 'travel'],
  [/\b(movie|party|club|game|entry)\b/, 'entertainment'],
  [/\b(shopping|clothes|gift)\b/, 'shopping'],
  [/\b(rent|electricity|wifi|groceries|grocery)\b/, 'home_bills'],
]
export function guessFromText(text, members, myId) {
  const t = text.toLowerCase()
  const m = t.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(k|lakh)?\b/)
  let amount = null
  if (m) amount = Number(m[1]) * (m[2] === 'k' ? 1000 : m[2] === 'lakh' ? 100000 : 1)
  const said = t.match(/([a-z]+)\s+(?:paid|ne|pay)\b/)?.[1]
  const payer =
    said &&
    members.find((x) => {
      const n = x.name.toLowerCase()
      return n === said || (said.length >= 4 && n.startsWith(said.slice(0, 4)))
    })
  let title = null
  let category = null
  for (const [re, cat] of GUESS_WORDS) {
    const w = t.match(re)?.[1]
    if (w) {
      title = w.charAt(0).toUpperCase() + w.slice(1)
      category = cat
      break
    }
  }
  return {
    title,
    amount: amount && amount > 0 ? amount : null,
    paid_by: payer?.name ?? (/\b(maine|mene|i paid)\b/.test(t) ? members.find((x) => x.id === myId)?.name ?? null : null),
    people_in: [],
    category,
  }
}

// Go again with this group: a fresh trip with the same people (claims kept),
// no bills or balances. Returns the new trip id; if someone already went
// again from this trip, returns that trip instead.
export async function reviveTrip(oldTripId, { tripName, startDate, endDate } = {}) {
  const { data, error } = await supabase.rpc('revive_trip', {
    p_old_trip_id: oldTripId,
    p_trip_name: tripName || null,
    p_start_date: startDate || null,
    p_end_date: endDate || null,
  })
  if (error) throw error
  return data
}

// The trip started from this one with "Go again", if any (and if this phone is on it).
export async function getRevivedTrip(oldTripId) {
  const { data, error } = await supabase
    .from('trips')
    .select('id, name')
    .eq('revived_from', oldTripId)
    .maybeSingle()
  if (error) return null
  return data
}
