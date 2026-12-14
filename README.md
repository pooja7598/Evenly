# evenly.

An App That Keeps Money Between Friends Settled

Split the cost of a trip or night out with friends. Mobile-first (390px), React + Vite + Tailwind, Supabase, deploys on Vercel.

## Screens built so far
1. **Home** (`/`) – your trips and a big "Start a trip" button.
2. **Start a trip** (`/start`) – trip name, your name, friends typed one by one, default split (Equal / Manual / Pick what you had).
3. **Trip page** (`/trips/:id`) – members, bills list (empty for now), "Add bill" (placeholder), "Share trip link" (opens WhatsApp).

`/join/:code` is a placeholder for the "find your name" screen that comes next.

## Set up Supabase (once)
1. Create a Supabase project.
2. Authentication > Sign In / Providers > turn on **Allow anonymous sign-ins**.
3. SQL Editor > New query > paste all of `database-setup.sql` > Run.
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
path to the app so links like `/trips/…` and `/join/…` work on refresh.

## How it works
- Every phone gets a silent anonymous Supabase account on first visit (`src/lib/auth.jsx`).
- "Save trip" calls the `start_trip` database function, which creates the trip, the members
  and a `trip_started` row in `events` in one transaction.
- Row level security: a phone sees a trip only once it is a member of it.
- Money is stored as whole paise (`amount_paise`), currency INR.
