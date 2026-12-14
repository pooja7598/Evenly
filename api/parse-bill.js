// Vercel serverless function: turns one typed line into a bill draft with Gemini.
// The Gemini key (GEMINI_API_KEY) lives only here, on the server.
// It never saves anything: the app shows the result and saves only when the person taps Save.
import { createClient } from '@supabase/supabase-js'

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
const DEADLINE_MS = 4600 // the app gives up at 5 s, so answer before that
const CATEGORIES = ['travel', 'food_dining', 'shopping', 'home_bills', 'entertainment', 'transport']

const SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'What it was for, 1-4 words, e.g. "Petrol"' },
    amount: { type: 'number', description: 'Total in rupees' },
    paid_by: { type: 'string', description: 'Exactly one name from the member list' },
    people_in: { type: 'array', items: { type: 'string' }, description: 'Names from the member list who share this bill' },
    category: { type: 'string', enum: CATEGORIES },
    confidence: {
      type: 'object',
      properties: {
        title: { type: 'number' },
        amount: { type: 'number' },
        paid_by: { type: 'number' },
        people_in: { type: 'number' },
        category: { type: 'number' },
      },
      required: ['title', 'amount', 'paid_by', 'people_in', 'category'],
    },
  },
  required: ['title', 'amount', 'paid_by', 'people_in', 'category', 'confidence'],
}

function prompt({ text, names, myName }) {
  return `You turn one line about a shared expense into JSON for a bill-splitting app used by friends in India.

Trip members (use these exact spellings in paid_by and people_in): ${names.map((n) => JSON.stringify(n)).join(', ')}
The person typing is: ${JSON.stringify(myName)}

Rules:
- Any word order. English mixed with Hindi/Hinglish: "maine"/"mene"/"I"/"me" = the person typing; "sabka"/"sab"/"all of us"/"everyone" = all members; "chhod ke"/"chodke"/"except"/"not"/"minus" = leave those people out; "ne" after a name = that person paid; "diya"/"paid"/"pay kiya" = paid.
- Match nicknames, short forms and misspellings to the closest member ("sandy" -> "Sandhya", "rahu" -> "Rahul").
- If nobody is named as payer, the person typing paid.
- If nobody is named as sharing, everyone is in.
- amount: the total in rupees as a number ("2.4k" = 2400, "₹2,400" = 2400, "1.5 lakh" = 150000).
- category: travel (flights, trains, hotels, stays), food_dining (meals, drinks, snacks, chai), shopping, home_bills (rent, electricity, groceries for the house), entertainment (movies, tickets, games, parties), transport (petrol, fuel, cab, auto, taxi, tolls, parking).
- title: short, capitalised, no names or amounts ("Petrol", "Dinner at Toit").
- confidence: 0 to 1 for each field; use below 0.6 when you guessed.
- Output JSON only.

Line: ${JSON.stringify(text)}`
}

async function callGemini(body, signal) {
  return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify(body),
    signal,
  })
}

async function askGemini(promptText, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const contents = [{ role: 'user', parts: [{ text: promptText }] }]
    // Current documented form first; older field names as a fallback.
    let r = await callGemini(
      { contents, generationConfig: { temperature: 0, responseFormat: { text: { mimeType: 'application/json', schema: SCHEMA } } } },
      controller.signal,
    )
    if (r.status === 400) {
      r = await callGemini(
        { contents, generationConfig: { temperature: 0, responseMimeType: 'application/json', responseJsonSchema: SCHEMA } },
        controller.signal,
      )
    }
    if (!r.ok) throw new Error(`gemini_${r.status}`)
    const data = await r.json()
    const out = data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
    return JSON.parse(out.replace(/^```(?:json)?\s*|\s*```$/g, ''))
  } finally {
    clearTimeout(timer)
  }
}

const clamp = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0)

// Keep only values the app can use; anything unknown becomes null with confidence 0.
export function clean(raw, names) {
  const byLower = new Map(names.map((n) => [n.toLowerCase(), n]))
  const name = (v) => (typeof v === 'string' ? byLower.get(v.trim().toLowerCase()) ?? null : null)
  const c = raw?.confidence ?? {}
  const amount = Number(raw?.amount)
  const paidBy = name(raw?.paid_by)
  const peopleIn = Array.isArray(raw?.people_in) ? [...new Set(raw.people_in.map(name).filter(Boolean))] : []
  const category = CATEGORIES.includes(raw?.category) ? raw.category : null
  const title = typeof raw?.title === 'string' ? raw.title.trim().slice(0, 60) : ''
  const okAmount = Number.isFinite(amount) && amount > 0 && amount < 1e8
  return {
    title: title || null,
    amount: okAmount ? Math.round(amount * 100) / 100 : null,
    paid_by: paidBy,
    people_in: peopleIn,
    category,
    confidence: {
      title: title ? clamp(c.title) : 0,
      amount: okAmount ? clamp(c.amount) : 0,
      paid_by: paidBy ? clamp(c.paid_by) : 0,
      people_in: peopleIn.length ? clamp(c.people_in) : 0,
      category: category ? clamp(c.category) : 0,
    },
  }
}

export default async function handler(req, res) {
  const received = Date.now()
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  if (!process.env.GEMINI_API_KEY) return res.status(503).json({ error: 'AI is not set up yet' })

  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}
  const text = String(body.text || '').trim().slice(0, 300)
  const tripId = String(body.trip_id || '')
  if (!token || !tripId || !text) return res.status(400).json({ error: 'Missing text or trip' })

  // Check this phone is on the trip, using its own Supabase session (row level security does the rest).
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const anon = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  const sb = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: userData, error: userErr } = await sb.auth.getUser(token)
  if (userErr || !userData?.user) return res.status(401).json({ error: 'Not signed in' })
  const { data: trip, error: tripErr } = await sb
    .from('trips')
    .select('id, closed_at, members(name, user_id)')
    .eq('id', tripId)
    .maybeSingle()
  if (tripErr || !trip) return res.status(403).json({ error: 'You are not on this trip' })
  if (trip.closed_at) return res.status(409).json({ error: 'This trip is closed' })

  const names = trip.members.map((m) => m.name)
  const myName = trip.members.find((m) => m.user_id === userData.user.id)?.name ?? names[0]

  const started = Date.now()
  try {
    const raw = await askGemini(prompt({ text, names, myName }), Math.max(1000, DEADLINE_MS - (started - received)))
    return res.status(200).json({ ok: true, ms: Date.now() - started, result: clean(raw, names) })
  } catch (e) {
    const reason = e?.name === 'AbortError' ? 'timeout' : String(e?.message || 'error').slice(0, 40)
    return res.status(502).json({ ok: false, reason, ms: Date.now() - started })
  }
}
