import { useEffect, useRef, useState, useMemo } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useAuth } from '../lib/auth'
import {
  getTrip,
  addBill,
  CATEGORIES,
  SPLIT_OPTIONS,
  parseRupees,
  splitEqually,
  formatRupees,
  parseBillWithAi,
  logAiEvent,
  guessFromText,
} from '../lib/trips'
import { Page, Header, Main, PrimaryButton, Card, Avatar, Loading, Notice, Context, Footer, inputClass } from '../components/ui'
import { JustTypeIt, CheckCard } from '../components/AiBill'

const AI_FIELDS = ['title', 'amount', 'paid_by', 'people_in', 'category']

export default function AddBill() {
  const { tripId } = useParams()
  const { user } = useAuth()
  const [trip, setTrip] = useState(undefined)
  const [loadError, setLoadError] = useState(null)

  useEffect(() => {
    getTrip(tripId).then(setTrip).catch((e) => setLoadError(e.message))
  }, [tripId])

  if (loadError || trip === null) {
    return (
      <Page>
        <Header title="Add a bill" back={`/trips/${tripId}`} />
        <Main>
          <Notice title="Can't open this trip">{loadError ?? "It doesn't exist, or this phone isn't part of it."}</Notice>
        </Main>
      </Page>
    )
  }
  if (trip === undefined) {
    return (
      <Page>
        <Header title="Add a bill" back={`/trips/${tripId}`} />
        <Main>
          <Loading />
        </Main>
      </Page>
    )
  }
  if (trip.closed_at) {
    return (
      <Page>
        <Header title="Add a bill" back={`/trips/${tripId}`} />
        <Main>
          <Notice title="This trip is closed">Bills can't be added or changed after closing. Settling still works.</Notice>
        </Main>
      </Page>
    )
  }
  return <AddBillScreen trip={trip} userId={user.id} />
}

// "Just type it" on top. Then either the AI check card, or the normal form
// (empty, or filled with whatever the AI understood).
function AddBillScreen({ trip, userId }) {
  const navigate = useNavigate()
  const members = trip.members ?? []
  const me = members.find((m) => m.user_id === userId)

  const [text, setText] = useState('')
  const [reading, setReading] = useState(false)
  const [mode, setMode] = useState('form') // 'form' | 'check'
  const [ai, setAi] = useState(null) // { result, aiFilled:Set, fallback:bool }
  const [formKey, setFormKey] = useState(0)
  const loggedEdits = useRef(new Set())
  const readId = useRef(0)

  function onAiEdit(field) {
    if (loggedEdits.current.has(field)) return
    loggedEdits.current.add(field)
    logAiEvent(trip.id, 'ai_field_edited', { field })
  }

  async function read() {
    const line = text.trim()
    if (!line || reading) return
    const id = ++readId.current
    setReading(true)
    const res = await parseBillWithAi(trip.id, line)
    if (id !== readId.current) return
    setReading(false)
    loggedEdits.current = new Set()
    if (res.ok) {
      logAiEvent(trip.id, 'ai_read', { ms: res.ms })
      const filled = new Set(AI_FIELDS.filter((f) => (f === 'people_in' ? res.result.people_in?.length : res.result[f] != null)))
      setAi({ result: res.result, aiFilled: filled, fallback: false })
      setMode('check')
    } else {
      logAiEvent(trip.id, 'ai_fallback', { reason: res.reason, ms: res.ms })
      // Keep whatever we can read ourselves, then open the normal form.
      const guess = guessFromText(line, members, me?.id)
      const filled = new Set(AI_FIELDS.filter((f) => (f === 'people_in' ? false : guess[f] != null)))
      setAi({ result: guess, aiFilled: filled, fallback: true })
      setMode('form')
      setFormKey((k) => k + 1)
    }
  }

  function openForm() {
    setMode('form')
    setFormKey((k) => k + 1)
  }

  const done = () => navigate(`/trips/${trip.id}`, { replace: true })
  const isAiForm = mode === 'form' && ai

  return (
    <Page>
      <Header title="Add a bill" back={`/trips/${trip.id}`} />
      <Main>
        <div className="flex flex-col gap-6">
          <Context>{trip.name} · open</Context>
          <JustTypeIt value={text} onChange={setText} onRead={read} reading={reading} />

          {isAiForm && ai.fallback && (
            <p role="status" className="rounded-2xl border-2 border-butter bg-card px-4 py-3 font-semibold">
              Couldn't read that in time. We filled in what we could; check the form below.
            </p>
          )}
          {isAiForm && !ai.fallback && (
            <p role="status" className="rounded-2xl bg-card px-4 py-3 text-[15px] text-muted">
              Filled from your line. Change anything before you save.
            </p>
          )}

          {mode === 'check' && ai ? (
            <CheckCard
              key={formKey}
              trip={trip}
              me={me}
              result={ai.result}
              onAiEdit={onAiEdit}
              onFillForm={openForm}
              onSaved={done}
            />
          ) : (
            <>
              {!ai && <p className="-mb-2 text-sm font-semibold tracking-wide text-muted uppercase">Or fill it in</p>}
              <AddBillForm
                key={formKey}
                trip={trip}
                userId={userId}
                prefill={ai?.result ?? null}
                method={ai ? 'ai_form' : 'form'}
                aiFilled={ai?.aiFilled ?? null}
                onAiEdit={onAiEdit}
                onSaved={done}
              />
            </>
          )}
        </div>
      </Main>
      <Footer>
        {mode === 'check' ? 'AI reads your line; nothing is saved until you tap Save.' : 'Nothing is saved until you tap Save.'}
      </Footer>
    </Page>
  )
}

// Turns an AI (or guessed) reading into starting values for the form or check card.
export function prefillToDraft(prefill, members, me) {
  const byName = (n) => members.find((m) => m.name === n)
  const people = (prefill?.people_in ?? []).map(byName).filter(Boolean)
  return {
    title: prefill?.title ?? '',
    amountText: prefill?.amount != null ? String(prefill.amount) : '',
    paidBy: byName(prefill?.paid_by)?.id ?? me?.id ?? members[0]?.id ?? '',
    cat: prefill?.category ?? null,
    inIds: new Set((people.length ? people : members).map((m) => m.id)),
  }
}

export function AddBillForm({ trip, userId, prefill = null, method = 'form', aiFilled = null, onAiEdit, onSaved }) {
  const members = trip.members ?? []
  const me = members.find((m) => m.user_id === userId)
  const pre = prefillToDraft(prefill, members, me)

  const [title, setTitle] = useState(pre.title)
  const [amountText, setAmountText] = useState(pre.amountText)
  const [paidBy, setPaidBy] = useState(pre.paidBy)
  const [cat, setCat] = useState(pre.cat)
  const [split, setSplit] = useState(prefill?.people_in?.length ? 'equal' : trip.default_split)
  const [exempt, setExempt] = useState(() => new Set(members.filter((m) => !pre.inIds.has(m.id)).map((m) => m.id)))
  const [manual, setManual] = useState(() => ({})) // memberId -> { in: bool, text: string }
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const total = parseRupees(amountText)
  const amountValid = total !== null && total > 0

  const equalMembers = members.filter((m) => !exempt.has(m.id))
  const equalShares = useMemo(
    () => (amountValid ? splitEqually(total, equalMembers.length) : []),
    [amountValid, total, equalMembers.length],
  )

  const manualRows = members
    .filter((m) => manual[m.id]?.in)
    .map((m) => ({ member: m, paise: parseRupees(manual[m.id]?.text || '0') }))
  const manualInvalid = manualRows.some((r) => r.paise === null)
  const manualSum = manualRows.reduce((s, r) => s + (r.paise ?? 0), 0)
  const manualLeft = amountValid ? total - manualSum : null

  let splitReady = false
  if (split === 'equal') splitReady = equalMembers.length > 0
  if (split === 'manual') splitReady = amountValid && manualRows.length > 0 && !manualInvalid && manualLeft === 0
  if (split === 'items') splitReady = true

  const canSave = title.trim() && amountValid && paidBy && cat && splitReady && !saving

  // Log the first change to any field the AI filled in.
  const edited = (field) => aiFilled?.has(field) && onAiEdit?.(field)

  function toggleExempt(id) {
    edited('people_in')
    setExempt((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function setManualRow(id, patch) {
    setManual((prev) => ({ ...prev, [id]: { in: false, text: '', ...prev[id], ...patch } }))
  }

  async function onSave(e) {
    e.preventDefault()
    if (!canSave) return
    let shares = []
    if (split === 'equal') shares = equalMembers.map((m) => ({ member_id: m.id }))
    if (split === 'manual') shares = manualRows.map((r) => ({ member_id: r.member.id, amount_paise: r.paise }))
    setSaving(true)
    setError(null)
    try {
      await addBill({
        tripId: trip.id,
        title: title.trim(),
        amountPaise: total,
        paidByMemberId: paidBy,
        category: cat,
        splitType: split,
        shares,
        method,
      })
      onSaved()
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  let saveHint = null
  if (!title.trim()) saveHint = 'Add what it was for.'
  else if (!amountValid) saveHint = 'Add the amount.'
  else if (!cat) saveHint = 'Pick a category.'
  else if (split === 'equal' && equalMembers.length === 0) saveHint = 'At least one person has to be in the split.'
  else if (split === 'manual' && manualRows.length === 0) saveHint = 'Tick who was in it.'
  else if (split === 'manual' && manualInvalid) saveHint = 'One of the amounts isn’t a number.'
  else if (split === 'manual' && manualLeft !== 0)
    saveHint = manualLeft > 0
      ? `${formatRupees(manualLeft)} still to assign before you can save.`
      : `${formatRupees(-manualLeft)} too much. Amounts must add up to the bill.`

  return (
        <form onSubmit={onSave} className="flex flex-col gap-7">
          <div>
            <label htmlFor="bill-title" className="mb-2 block font-bold">
              What was it for?
            </label>
            <input
              id="bill-title"
              className={inputClass}
              placeholder="Dinner at the dhaba"
              value={title}
              onChange={(e) => {
                edited('title')
                setTitle(e.target.value)
              }}
              maxLength={60}
              autoComplete="off"
              required
            />
          </div>

          <div>
            <label htmlFor="bill-amount" className="mb-2 block font-bold">
              Amount
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-[22px] font-bold">₹</span>
              <input
                id="bill-amount"
                className={`${inputClass} pl-10 text-[22px] font-bold`}
                placeholder="0"
                inputMode="decimal"
                value={amountText}
                onChange={(e) => {
                  edited('amount')
                  setAmountText(e.target.value)
                }}
                autoComplete="off"
                required
              />
            </div>
            {amountText && !amountValid && (
              <p className="mt-2 text-sm font-semibold">Type an amount like 1200 or 1200.50.</p>
            )}
          </div>

          <fieldset>
            <legend className="mb-3 font-bold">Who paid?</legend>
            <div className="flex flex-wrap gap-2">
              {members.map((m, i) => {
                const selected = paidBy === m.id
                return (
                  <label
                    key={m.id}
                    className={`flex cursor-pointer items-center gap-2 rounded-full border-2 py-1.5 pr-4 pl-1.5 ${
                      selected ? 'border-charcoal bg-butter' : 'border-line bg-card'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paid-by"
                      className="sr-only"
                      checked={selected}
                      onChange={() => {
                        edited('paid_by')
                        setPaidBy(m.id)
                      }}
                    />
                    <Avatar name={m.name} index={i} size="size-8" />
                    <span className="font-semibold">
                      {m.name}
                      {m.id === me?.id ? ' (you)' : ''}
                    </span>
                    {selected && <Check />}
                  </label>
                )
              })}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-3 font-bold">Category</legend>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((c) => {
                const selected = cat === c.value
                return (
                  <label
                    key={c.value}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-full border-2 px-4 py-2 font-semibold ${c.className} ${
                      selected ? 'border-charcoal' : 'border-transparent opacity-80'
                    }`}
                  >
                    <input
                      type="radio"
                      name="category"
                      className="sr-only"
                      checked={selected}
                      onChange={() => {
                        edited('category')
                        setCat(c.value)
                      }}
                    />
                    {selected && <Check />}
                    {c.label}
                  </label>
                )
              })}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-1 font-bold">Split</legend>
            <p className="mb-3 text-sm text-muted">Starts as the trip's default. Changes here apply to this bill only.</p>
            <div className="grid grid-cols-3 gap-2" role="radiogroup">
              {SPLIT_OPTIONS.map((opt) => {
                const selected = split === opt.value
                return (
                  <label
                    key={opt.value}
                    className={`flex min-h-14 cursor-pointer items-center justify-center rounded-2xl border-2 px-2 text-center text-[15px] leading-tight font-bold ${
                      selected ? 'border-charcoal bg-butter' : 'border-line bg-card'
                    }`}
                  >
                    <input
                      type="radio"
                      name="split"
                      className="sr-only"
                      checked={selected}
                      onChange={() => setSplit(opt.value)}
                    />
                    {opt.label}
                  </label>
                )
              })}
            </div>

            <div className="mt-4">
              {split === 'equal' && (
                <Card>
                  <ul>
                    {members.map((m, i) => {
                      const isIn = !exempt.has(m.id)
                      const idx = equalMembers.findIndex((x) => x.id === m.id)
                      return (
                        <li key={m.id} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0">
                          <Avatar name={m.name} index={i} />
                          <div className="min-w-0 flex-1">
                            <p className={`truncate font-semibold ${isIn ? '' : 'text-muted line-through'}`}>{m.name}</p>
                            <p className="text-sm text-muted">
                              {isIn ? (amountValid ? formatRupees(equalShares[idx]) : 'In the split') : 'Exempt from this bill'}
                            </p>
                          </div>
                          <Switch
                            on={isIn}
                            onLabel="In"
                            offLabel="Exempt"
                            label={`${m.name} in this bill`}
                            onChange={() => toggleExempt(m.id)}
                          />
                        </li>
                      )
                    })}
                  </ul>
                </Card>
              )}

              {split === 'manual' && (
                <>
                  <Card>
                    <ul>
                      {members.map((m, i) => {
                        const row = manual[m.id] ?? { in: false, text: '' }
                        return (
                          <li key={m.id} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0">
                            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                              <input
                                type="checkbox"
                                className="size-5 shrink-0 accent-charcoal"
                                checked={row.in}
                                onChange={(e) => setManualRow(m.id, { in: e.target.checked })}
                              />
                              <Avatar name={m.name} index={i} />
                              <span className={`truncate font-semibold ${row.in ? '' : 'text-muted'}`}>{m.name}</span>
                            </label>
                            <div className="relative w-28 shrink-0">
                              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 font-bold text-muted">₹</span>
                              <input
                                aria-label={`${m.name}'s amount`}
                                className="h-12 w-full rounded-xl border-2 border-charcoal bg-card pr-3 pl-7 text-right text-[17px] font-semibold focus:outline-none disabled:border-line disabled:bg-cream disabled:text-muted"
                                inputMode="decimal"
                                placeholder="0"
                                value={row.text}
                                disabled={!row.in}
                                onChange={(e) => setManualRow(m.id, { text: e.target.value })}
                              />
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </Card>
                  <p role="status" className="mt-3 rounded-2xl bg-card px-4 py-3 font-semibold">
                    {!amountValid
                      ? 'Add the bill amount first.'
                      : manualLeft === 0
                        ? `Adds up: ${formatRupees(manualSum)} of ${formatRupees(total)}`
                        : manualLeft > 0
                          ? `${formatRupees(manualSum)} of ${formatRupees(total)} · ${formatRupees(manualLeft)} left`
                          : `${formatRupees(manualSum)} of ${formatRupees(total)} · ${formatRupees(-manualLeft)} too much`}
                  </p>
                </>
              )}

              {split === 'items' && (
                <Card className="p-5">
                  <p className="font-bold">This bill stays open</p>
                  <p className="mt-1 text-muted">
                    Each person ticks “I was part of this” on the trip page. It's split equally between everyone who
                    ticks.
                  </p>
                </Card>
              )}
            </div>
          </fieldset>

          {error && (
            <p role="alert" className="rounded-2xl bg-bubblegum px-4 py-3 font-semibold">
              Couldn't save the bill: {error}
            </p>
          )}

          <div>
            <PrimaryButton type="submit" disabled={!canSave}>
              {saving ? 'Saving…' : 'Save bill'}
            </PrimaryButton>
            {saveHint && !saving && <p className="mt-2 text-center text-sm text-muted">{saveHint}</p>}
          </div>
        </form>
  )
}

export function Check() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

// A switch that always says its state in words.
export function Switch({ on, onLabel, offLabel, label, onChange, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className="flex shrink-0 items-center gap-2 disabled:opacity-50"
    >
      <span className="w-14 text-right text-sm font-semibold">{on ? onLabel : offLabel}</span>
      <span className={`relative h-8 w-14 rounded-full transition ${on ? 'bg-charcoal' : 'bg-line'}`}>
        <span
          className={`absolute top-1 size-6 rounded-full bg-white shadow transition-all ${on ? 'left-7' : 'left-1'}`}
        />
      </span>
    </button>
  )
}
