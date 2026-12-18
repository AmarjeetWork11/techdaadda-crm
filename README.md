# TechDaAdda CRM

Internal lead, quotation and payment CRM for the TechDaAdda team. Built with Next.js (App Router), Supabase (Postgres, Auth, Row Level Security) and deployed to Netlify. Timezone is Asia/Kolkata and currency is INR.

Roles:

- **ADMIN**: everything, including CSV import/export and Settings.
- **SALES**: works only on leads assigned to them (enforced by RLS and server actions).

## Security rules

- **Never commit secrets.** `.env.local` is git-ignored. Only `.env.example` (no values) is tracked.
- **Never commit real lead CSVs**, customer data, emails, passwords or Supabase user IDs.
- Do not put the Supabase `service_role` / secret key anywhere in this app. It only needs the publishable key.
- Do not paste real credentials into issues, pull requests or chat.

## Prerequisites

- Node.js 20.9 or newer and npm
- A Supabase project (the free tier is enough to start)
- A Netlify account for deployment

## 1. Supabase setup

### 1.1 Apply migrations

Apply every file in `supabase/migrations/` in filename order, either:

- **SQL editor**: open each file in the Supabase dashboard (SQL Editor), paste and run, in order:
  1. `20260318000001_init_schema.sql`
  2. `20260318000002_rls_and_helpers.sql`
  3. `20260318000003_functions_audit.sql`
  4. `20260318000004_import_and_quotes.sql`
  5. `20260318000005_dashboard_views.sql`
- **Supabase CLI**: `supabase link --project-ref <ref>` then `supabase db push`.

### 1.2 Create Auth users

In the dashboard go to **Authentication → Users → Add user** and create one user per team member (for example the admin and the sales member). Tick **Auto Confirm User**. Copy each user's UUID.

### 1.3 Bootstrap the workspace

1. Open `supabase/scripts/bootstrap_workspace.sql`.
2. In the SQL editor, replace the placeholder UUIDs (`v_admin_user_id`, `v_sales_user_id`) and display names with the real values. Do this only in the editor; **do not commit** the edited file.
3. Run it as the project owner. It creates the workspace, memberships, default settings and the quote number sequence.

A user without a `workspace_members` row can sign in but is shown a "not linked to a workspace" message and signed out.

### 1.4 Auth URL configuration

Under **Authentication → URL Configuration**:

- **Site URL**: your production URL, for example `https://your-site.netlify.app`
- **Redirect URLs**: add
  - `https://your-site.netlify.app/auth/callback`
  - `http://localhost:3000/auth/callback`

Password reset emails will not work until the callback URL is allowed.

## 2. Environment variables

Copy the template and fill in the values from **Project Settings → API**:

```bash
cp .env.example .env.local
```

| Variable | Description |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL, `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key (safe for the browser; protected by RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server only.** Required for Settings → Add user / Set password. Never use `NEXT_PUBLIC_`. |

Older projects may call the publishable value the "anon" key; set `NEXT_PUBLIC_SUPABASE_ANON_KEY` only as a fallback.

Passwords for sales users are set by the admin in **Settings**. Self-serve Forgot password is disabled.

## 3. Run locally

```bash
npm ci
npm run dev        # http://localhost:3000
```

Other scripts:

```bash
npm run typecheck  # tsc --noEmit
npm test           # vitest
npm run lint
npm run build      # production build
```

## 4. Deploy to Netlify

This is a server-rendered Next.js app. **Do not use `output: "export"` / static hosting**: authentication, server actions and middleware need the Next.js runtime, which `@netlify/plugin-nextjs` provides.

1. Push the repository to your Git host (without secrets or CSVs).
2. In Netlify choose **Add new site → Import an existing project** and select the repository.
3. Build settings are read from `netlify.toml`:
   - Build command: `npm run build`
   - Plugin: `@netlify/plugin-nextjs` (listed in `devDependencies`)
   - Leave the publish directory to the plugin default; do not set it to `out`.
4. Under **Site configuration → Environment variables** add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. They are read at build time, so redeploy after changing them.
5. Deploy, then update the Supabase **Site URL** and **Redirect URLs** (section 1.4) to the Netlify URL.

The app sends `X-Robots-Tag: noindex` and a restrictive `robots.txt`; it is meant for internal use only.

## 5. Importing the lead CSV

1. Sign in as an ADMIN and open **CSV Import & Export**.
2. Choose the master sheet CSV. The page shows a preview and writes nothing yet: column mapping, sample rows, invalid phone and ambiguous status counts, duplicate groups and shared phone numbers. Derived columns (Priority, Next action, Outstanding, Queue key, Phone check) are ignored and recomputed.
3. Pick a duplicate mode:
   - **Skip duplicates** (default): existing leads are left untouched.
   - **Update matched leads**: matched leads are updated from the CSV.
4. Confirm the import. Rows are sent in batches of 100 and the result shows inserted, updated, skipped and invalid counts. Invalid rows can be downloaded as an error CSV from the result panel or the **Recent imports** list.

### Verifying the 248-lead import

After importing the master sheet:

- The result summary should total 248 rows (inserted + updated + skipped + invalid = 248). A first import into an empty workspace should report 248 inserted, apart from any rows flagged invalid.
- **Overview** should show the same number of active leads.
- In the SQL editor you can cross-check: `select count(*) from leads where archived_at is null;`
- Re-importing the same file in **Skip duplicates** mode should insert nothing new.
- Use **Export leads CSV** to download the data back out. Exported cells starting with `=`, `+`, `-` or `@` are escaped to prevent spreadsheet formula injection.

## 6. Password reset

- Users click **Forgot your password?** on the sign-in page, enter their email and follow the emailed link. The link goes through `/auth/callback` and lands on `/reset-password`, where they set a new password and are returned to sign in.
- If email delivery fails, an admin can open **Supabase → Authentication → Users**, select the user and choose **Send password recovery**.
- Supabase's built-in email sender is rate limited on the free tier. For regular use configure a custom SMTP provider under **Authentication → SMTP Settings**.

## 7. Free tier notes

- **Supabase free**: projects pause after about a week of inactivity (resume from the dashboard), with limited database size, no automatic backups and rate-limited auth emails. Export leads regularly from the CSV page.
- **Netlify free**: monthly build minute, bandwidth and serverless function limits apply. This internal CRM with a small team normally fits comfortably.
- Keep the team small and the lead list within 10,000 rows (the export and pickers are capped for performance).

## 8. Project layout

```
src/app/(app)/        authenticated pages (overview, leads, priority, follow-ups, pipeline,
                      quotations, payments, import, activity, settings)
src/app/(auth)/       login, forgot-password, reset-password
src/app/auth/callback Supabase auth code exchange
src/app/actions/      server actions (leads, quotations, payments, import, settings)
src/lib/              Supabase clients, auth helpers, queries, CSV parsing, formatting
supabase/migrations/  database schema, RLS and functions
supabase/scripts/     bootstrap script (edit values in the SQL editor only)
```
