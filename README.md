# FREQ Mod Site

Standalone moderator dashboard for FREQ. Separate Render deployment from
the main FREQ app, but reads/writes the same Supabase project.

## How auth works

1. A moderator signs in with their **existing FREQ username + password** —
   there is no separate mod-only account system.
2. This service verifies the password the exact same way FREQ itself does
   (PBKDF2-SHA256, 100k iterations, against the `salt`/`hash` columns on
   `accounts`).
3. **Only after** the password checks out does it look at `moderator_roles`.
   - If the account has an active role row → a real `mod_sessions` cookie
     is issued and the real dashboard loads real data from `/mod-api/*`.
   - If not → no session is created. The frontend routes them to
     `honeypot.html`, which only ever talks to `/honeypot-api/*` — a set
     of routes that don't import the Supabase client at all, so there is
     no code path by which a non-moderator can receive real moderation
     data, even briefly.

Every `/mod-api/*` request re-checks `moderator_roles` live (not just at
login), so revoking someone's role kills their access on their very next
request, and `mod-api/audit/moderators/revoke` also force-deletes their
active session immediately.

## Setup

```bash
npm install
cp .env.example .env
# fill in SUPABASE_SERVICE_ROLE_KEY from Supabase project settings > API
npm start
```

## Deploying to Render

1. Push this repo to GitHub (e.g. `Slimey2017/FREQ-MOD`)
2. New Web Service on Render → connect the repo
3. Build command: `npm install`
4. Start command: `npm start`
5. Environment variables (Render dashboard → Environment):
   - `SUPABASE_URL` = `https://ipwhejbysvyfjnbegdoj.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY` = (from Supabase project settings → API
     → service_role key — **never** the anon key, this needs full access)
   - `NODE_ENV` = `production`

## Adding more moderators

Only an existing `admin` can grant roles, via the Accounts→Audit workspace
UI (not yet built as a form — for now, run this in Supabase SQL editor or
ask me to add the grant/revoke UI):

```sql
insert into moderator_roles (username, role, granted_by)
values ('their_freq_username', 'moderator', 'slimey2017')
on conflict (username, role) do update set active = true, revoked_at = null, revoked_by = null;
```

Valid roles: `moderator`, `senior_mod`, `rights_reviewer`,
`verification_reviewer`, `admin`.

## What's real vs. stub right now

All 6 workspaces (Overview, Reports, Messages, Rights, Verification,
Accounts) plus the Audit log hit real Supabase data and real actions.
The UI for each is intentionally plain (prompt()/confirm() dialogs for
actions) — functional first pass, worth prettying up once you're using
it day to day and know which flows need to be fast.

Not built yet:
- Verification document viewer (decryption/blob viewer) — currently just
  shows metadata, not the actual ID/selfie images. FREQ's own admin UI
  already has this; worth reusing that flow rather than rebuilding it.
- Tiered permission enforcement beyond admin-only role management — right
  now any active role can hit any real workspace route. The `permissions`
  jsonb column on `moderator_roles` is there for this but unused so far.

## The honeypot

Non-moderators who successfully log in with a real (non-mod) FREQ account
see a fake dashboard with one fake pending report from `MrBeast392`.
Clicking into it triggers a chaos animation (flying cats/dogs, explosions,
fake crash) that ends on an "apply to be a mod" screen. Clicking anything
else first shows `ERROR 969`. Nothing on this path ever queries Supabase.
