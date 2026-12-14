# evenly.

An App That Keeps Money Between Friends Settled

Split the cost of a trip or night out with friends. Mobile-first (390px), React + Vite + Tailwind, Supabase, deploys on Vercel.

## Screens built so far
1. **Home** (`/`) – your trips and a big "Start a trip" button.
2. **Start a trip** (`/start`) – trip name, your name, friends typed one by one, default split (Equal / Manual / Pick what you had).
3. **Trip page** (`/trips/:id`) – members, bills (newest first, who paid, category pill), "Add bill", "Share trip link" (opens WhatsApp). Open "Pick what you had" bills show an "I was part of this" tick.
5. **My share** (`/trips/:id/me`) – what you owe or are owed after netting, who you pay or who pays you, and a "Why?" breakdown of your own shares.
4. **Add bill** (`/trips/:id/bills/new`) – what it was for, amount, who paid, category, and the split (Equal with exemptions / Manual amounts that must add up / Pick what you had).

6. **Which one are you?** (`/join/:code`) – opened from the shared link. Tap an unclaimed name to tie this phone to it and open My share. "That's me, but on a new phone" asks the trip starter to approve moving a claimed name; the starter sees Approve / Decline on the trip page.

## Design reference
Layout and wording follow the 7-page Evenly wireframes (PDF in the project files). Top-level screens show the white wordmark with a status pill; inner screens show a white back button with the title. Every screen ends with a short reassurance footer.

7. **Close the trip** (`/trips/:id/close`, starter only) – confirm screen from the wireframe, then the trip locks and WhatsApp opens with a message that names no amounts.

8. **Settle** (`/trips/:id/settle/:settlementId`) – "Paid by UPI" or "Paid in cash" (people pay outside Evenly, in their own UPI app or cash). Marks the payment "says paid" with that method.
9. **Coming back to you** (`/trips/:id/back`) – the payer's list: says paid (Butter Yellow chip + Confirm), not yet (grey), settled (Lime Green chip with tick). Only the payer sees it.

## Set up Supabase (once)
1. Create a Supabase project.
2. Authentication > Sign In / Providers > turn on **Allow anonymous sign-ins**.
3. SQL Editor > New query > run each file in `sql/` once, in order (`01-setup.sql`, then `02-add-bill.sql`, `03-my-share.sql`, `04-wireframe-match.sql`, `05-claim-name.sql`, `06-close-trip.sql`, `07-settle.sql`, `08-reminders-nudges.sql`, `09-ai-events.sql`, `10-go-again.sql`, `11-remove-upi.sql`, `12-start-trip-required.sql`, `13-go-again-dates.sql`, …). Each file only adds to the ones before it.
4. Copy the project URL and anon (publishable) key from Project Settings > API.

## Run locally
```bash
cp .env.example .env      # then fill in the two values
npm install
npm run dev
```

## Deploy on Vercel
Import the repo in Vercel (framework preset: Vite), add the two environment variables
`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, and deploy. `vercel.json` sends every
path except `/api/…` to the app so links like `/trips/…` and `/join/…` work on refresh.

For "Just type it" (Add bill with AI) also add `GEMINI_API_KEY` (no `VITE_` prefix, so it stays
on the server). Optional: `GEMINI_MODEL` (default `gemini-3.5-flash-lite`). The AI runs only in
the Vercel function `api/parse-bill.js`; it checks the phone is on the trip, never saves anything,
and the app falls back to the normal form if it fails or takes over 5 seconds.

## How it works
- Every phone gets a silent anonymous Supabase account on first visit (`src/lib/auth.jsx`).
- "Save bill" calls `add_bill`, which checks the split, writes each person's share to `bill_shares`
  and logs a `bill_added` event (`method: form`). Ticking "I was part of this" calls
  `set_bill_participation`, which re-splits the open bill equally among everyone who ticked.
- **My share** calls `get_my_share`, which nets the whole trip inside the database
  (net = paid − shares, rounded to whole rupees, leftover rupee to the member owed most,
  then greedy matching) and returns only the caller's own payments. `bill_shares` rows
  are readable only by their owner, so no phone can list what everyone else owes.
- Claiming uses `get_trip_for_claim` / `claim_member` (first tap wins) and logs a `claimed` event with
  `hours_since_trip_started` and `within_48h`. New-phone requests live in `claim_requests`.
- Closing calls `close_trip`: nets the trip once with `_net_trip`, saves each payment in `settlements`
  (status `not_yet`), sets `trips.closed_at` and logs `trip_closed`. Triggers then block changes to
  bills, splits and members (picking your name still works). After closing, My share reads from
  `settlements`, so the numbers never move.
- Settling: `mark_says_paid` (friend), `confirm_settlement` (payer) log `says_paid` / `confirmed` events.
  Evenly never asks for or stores a UPI ID. Written-off payments never count as settled.
- Forms: every required field has a "*". On Save with a problem, nothing saves; the first problem
  field is scrolled to, focused and shaken (not with reduce motion), and every problem field gets a
  Vermilion border, a "!" and words under it (`src/lib/formErrors.jsx`).
- Reminders: each person picks Day 3 (default), a day, or Never on My share (private; stored in
  member columns phones can't read). Days count from the day the trip closed, India time. On/after
  that day a Butter Yellow banner shows while they still owe; "Add to my calendar" downloads an .ics.
- Nudges: the payer's Nudge opens the day after the friend's reminder day (day 5 if Never), one per
  person per trip, worded by Evenly. Shows as a Bubblegum Pink banner; logs `nudge_sent`.
- "Save trip" calls the `start_trip` database function, which creates the trip, the members
  and a `trip_started` row in `events` in one transaction.
- Row level security: a phone sees a trip only once it is a member of it.
- Money is stored as whole paise (`amount_paise`), currency INR.
