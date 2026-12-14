import { useState } from 'react'
import { addBill, CATEGORIES, category, parseRupees, splitEqually, formatRupees } from '../lib/trips'
import { PrimaryButton, QuietButton, Card, Avatar, inputClass } from './ui'
import { Check, Switch, prefillToDraft } from '../screens/AddBill'
import { useFormErrors, FieldError, groupErrorClass } from '../lib/formErrors'

// Below this the field is highlighted with the words "Check this".
const SURE = 0.7

// The "Just type it" box at the top of Add bill.
export function JustTypeIt({ value, onChange, onRead, reading }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onRead()
      }}
    >
      <label htmlFor="just-type" className="mb-2 block font-bold">
        Just type it
      </label>
      <div className="flex gap-2">
        <input
          id="just-type"
          className={`${inputClass} min-w-0 flex-1`}
          placeholder="Type it the way you'd say it"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={300}
          autoComplete="off"
          enterKeyHint="go"
        />
        <button
          type="submit"
          disabled={!value.trim() || reading}
          className="min-h-14 shrink-0 rounded-2xl bg-charcoal px-5 text-[17px] font-bold text-white disabled:opacity-40"
        >
          {reading ? 'Reading…' : 'Read it'}
        </button>
      </div>
      <p className="mt-2 text-sm text-muted">Like “sandy paid 2400 petrol, all of us except rahul”</p>
      {reading && (
        <p role="status" className="mt-3 font-semibold">
          Reading your line…
        </p>
      )}
    </form>
  )
}

// Wireframe p6: "CHECK BEFORE SAVING". Every field can be changed; nothing saves until Save bill.
export function CheckCard({ trip, me, result, onAiEdit, onFillForm, onSaved }) {
  const members = trip.members ?? []
  const start = prefillToDraft(result, members, me)
  const conf = result.confidence ?? {}

  const [title, setTitle] = useState(start.title)
  const [amountText, setAmountText] = useState(start.amountText)
  const [paidBy, setPaidBy] = useState(result.paid_by ? start.paidBy : '')
  const [cat, setCat] = useState(start.cat)
  const [inIds, setInIds] = useState(start.inIds)
  const [open, setOpen] = useState(null) // which field is being changed
  const [touched, setTouched] = useState(() => new Set())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const { errors, check, clear, field } = useFormErrors()

  const total = parseRupees(amountText)
  const amountValid = total !== null && total > 0
  const inMembers = members.filter((m) => inIds.has(m.id))
  const outMembers = members.filter((m) => !inIds.has(m.id))
  const shares = amountValid ? splitEqually(total, inMembers.length) : []
  const payer = members.find((m) => m.id === paidBy)

  // A field needs checking if the AI was unsure and nobody has changed it yet, or if it's empty.
  const unsure = (field, empty) => empty || (!touched.has(field) && (conf[field] ?? 0) < SURE)

  function edit(name) {
    onAiEdit(name)
    clear(name)
    setTouched((prev) => new Set(prev).add(name))
  }

  async function save() {
    if (saving) return
    const ok = check([
      ['amount', !amountText.trim() ? 'Add an amount' : !amountValid ? 'Type an amount like 1200 or 1200.50' : null],
      ['category', cat ? null : 'Pick a category'],
      ['title', title.trim() ? null : 'Add what it was for'],
      ['paid_by', paidBy ? null : 'Pick who paid'],
      ['people_in', inMembers.length ? null : 'At least one person has to be in the split'],
    ])
    if (!ok) return
    setSaving(true)
    setError(null)
    try {
      await addBill({
        tripId: trip.id,
        title: title.trim(),
        amountPaise: total,
        paidByMemberId: paidBy,
        category: cat,
        splitType: 'equal',
        shares: inMembers.map((m) => ({ member_id: m.id })),
        method: 'ai',
      })
      onSaved()
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  const toggle = (f) => setOpen((o) => (o === f ? null : f))
  const even = shares.length > 0 && shares.every((x) => x === shares[0])
  const eachText = amountValid && inMembers.length ? `${even ? '' : 'about '}${formatRupees(shares[0])} each` : ''
  const notInText = outMembers.length ? `${outMembers.map((m) => m.name).join(', ')} not in` : 'everyone in'
  const catInfo = cat ? category(cat) : null

  return (
    <div className="flex flex-col gap-4">
      <Card className="p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[13px] font-bold tracking-wide text-muted uppercase">Check before saving</p>
          <span className="rounded-full bg-bubblegum px-3 py-1 text-[13px] font-bold">AI filled this</span>
        </div>

        {/* Amount + category */}
        <div
          ref={(el) => {
            field('amount')(el)
            field('category')(el)
          }}
          className={`-mx-2 mt-3 rounded-2xl px-2 py-2 ${unsure('amount', !amountValid) || unsure('category', !cat) ? 'bg-butter/35' : ''} ${
            errors.amount || errors.category ? groupErrorClass : ''
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => toggle('amount')}
              aria-expanded={open === 'amount'}
              className="min-w-0 text-left"
            >
              <span className="block text-[40px] leading-none font-extrabold tracking-tight">
                {amountValid ? formatRupees(total) : '₹ ?'}
              </span>
              <span className="mt-1 block text-sm font-semibold underline">Change amount</span>
            </button>
            <button
              type="button"
              onClick={() => toggle('category')}
              aria-expanded={open === 'category'}
              className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-bold ${catInfo ? catInfo.className : 'border-2 border-dashed border-charcoal'}`}
            >
              {catInfo ? catInfo.label : 'Pick category'}
            </button>
          </div>
          <CheckWords show={unsure('amount', !amountValid)} empty={!amountValid} what="the amount" />
          <CheckWords show={unsure('category', !cat)} empty={!cat} what="the category" />
          <FieldError name="amount" errors={errors} />
          <FieldError name="category" errors={errors} />

          {open === 'amount' && (
            <div className="relative mt-3">
              <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-[20px] font-bold">₹</span>
              <input
                aria-label="Amount"
                autoFocus
                className={`${inputClass} pl-10 text-[20px] font-bold`}
                inputMode="decimal"
                value={amountText}
                onChange={(e) => {
                  edit('amount')
                  setAmountText(e.target.value)
                }}
              />
            </div>
          )}
          {open === 'category' && (
            <div className="mt-3 flex flex-wrap gap-2">
              {CATEGORIES.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => {
                    edit('category')
                    setCat(c.value)
                    setOpen(null)
                  }}
                  className={`flex items-center gap-1.5 rounded-full border-2 px-4 py-2 font-semibold ${c.className} ${
                    cat === c.value ? 'border-charcoal' : 'border-transparent'
                  }`}
                >
                  {cat === c.value && <Check />}
                  {c.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* For */}
        <Row
          name="title"
          errors={errors}
          field={field}
          label="For"
          what="what it was for"
          value={title.trim() || 'Add what it was for'}
          unsure={unsure('title', !title.trim())}
          empty={!title.trim()}
          open={open === 'title'}
          onChange={() => toggle('title')}
        >
          <input
            aria-label="What was it for?"
            autoFocus
            className={inputClass}
            value={title}
            maxLength={60}
            onChange={(e) => {
              edit('title')
              setTitle(e.target.value)
            }}
          />
        </Row>

        {/* Paid by */}
        <Row
          name="paid_by"
          errors={errors}
          field={field}
          label="Paid by"
          what="who paid"
          value={payer ? `${payer.name}${payer.id === me?.id ? ' (you)' : ''}` : 'Pick who paid'}
          unsure={unsure('paid_by', !payer)}
          empty={!payer}
          open={open === 'paid_by'}
          onChange={() => toggle('paid_by')}
        >
          <div className="flex flex-wrap gap-2">
            {members.map((m, i) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  edit('paid_by')
                  setPaidBy(m.id)
                  setOpen(null)
                }}
                className={`flex items-center gap-2 rounded-full border-2 py-1.5 pr-4 pl-1.5 ${
                  paidBy === m.id ? 'border-charcoal bg-butter' : 'border-line bg-card'
                }`}
              >
                <Avatar name={m.name} index={i} size="size-8" />
                <span className="font-semibold">{m.name}</span>
                {paidBy === m.id && <Check />}
              </button>
            ))}
          </div>
        </Row>

        {/* Split */}
        <Row
          name="people_in"
          errors={errors}
          field={field}
          label="Split"
          what="who's in"
          value={inMembers.length ? `Equal, ${inMembers.length} ${inMembers.length === 1 ? 'person' : 'people'}` : 'Nobody in yet'}
          sub={[eachText, notInText].filter(Boolean).join(' · ')}
          unsure={unsure('people_in', !inMembers.length)}
          empty={!inMembers.length}
          open={open === 'people_in'}
          onChange={() => toggle('people_in')}
        >
          <ul className="rounded-2xl border border-line">
            {members.map((m, i) => {
              const isIn = inIds.has(m.id)
              return (
                <li key={m.id} className="flex items-center gap-3 border-b border-line px-3 py-2.5 last:border-b-0">
                  <Avatar name={m.name} index={i} size="size-8" />
                  <span className={`min-w-0 flex-1 truncate font-semibold ${isIn ? '' : 'text-muted line-through'}`}>{m.name}</span>
                  <Switch
                    on={isIn}
                    onLabel="In"
                    offLabel="Not in"
                    label={`${m.name} in this bill`}
                    onChange={() => {
                      edit('people_in')
                      setInIds((prev) => {
                        const next = new Set(prev)
                        if (next.has(m.id)) next.delete(m.id)
                        else next.add(m.id)
                        return next
                      })
                    }}
                  />
                </li>
              )
            })}
          </ul>
        </Row>
      </Card>

      {error && (
        <p role="alert" className="rounded-2xl bg-bubblegum px-4 py-3 font-semibold">
          Couldn't save the bill: {error}
        </p>
      )}
      <div>
        <PrimaryButton type="button" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save bill'}
        </PrimaryButton>
      </div>
      <QuietButton type="button" onClick={onFillForm}>
        Fill the form instead
      </QuietButton>
    </div>
  )
}

function Row({ name, errors, field, label, what, value, sub, unsure, empty, open, onChange, children }) {
  return (
    <div
      ref={field(name)}
      className={`-mx-2 mt-1 border-t border-line px-2 py-3.5 ${unsure ? 'rounded-2xl border-transparent bg-butter/35' : ''} ${
        errors[name] ? `${groupErrorClass} mt-3 border-transparent` : ''
      }`}
    >
      <div className="flex items-center gap-3">
        <span className="w-16 shrink-0 text-muted">{label}</span>
        <div className="min-w-0 flex-1 text-right">
          <p className={`font-bold ${empty ? 'text-muted' : ''}`}>{value}</p>
          {sub && <p className="text-sm text-muted">{sub}</p>}
        </div>
        <button type="button" onClick={onChange} aria-expanded={open} className="shrink-0 font-semibold underline">
          {open ? 'Done' : 'Change'}
        </button>
      </div>
      <CheckWords show={unsure && !errors[name]} empty={empty} what={what} />
      <FieldError name={name} errors={errors} />
      {open && <div className="mt-3">{children}</div>}
    </div>
  )
}

// Low confidence is always said in words, not only by the highlight.
function CheckWords({ show, empty, what }) {
  if (!show) return null
  return (
    <p className="mt-1.5 flex items-center gap-1.5 text-sm font-bold">
      <span aria-hidden="true" className="grid size-5 place-items-center rounded-full bg-charcoal text-[12px] text-white">
        !
      </span>
      {empty ? `Add this: the AI couldn't tell ${what}` : `Check this: the AI wasn't sure about ${what}`}
    </p>
  )
}
