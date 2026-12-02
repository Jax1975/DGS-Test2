# DGS App V82 – Supabase integration foundation

This package upgrades the supplied `DGS-Test-main` prototype with the first V82 authentication and access-control implementation.

## Included in this package

- DGS supplied logo retained in the login and application header.
- Supabase email/password authentication using the supplied project URL and publishable key.
- Forgot-password email flow and password update screen.
- Registration creates a pending Operator profile; administrator approval is required.
- Cloudflare Turnstile CAPTCHA integration point (requires a site key and Supabase Auth CAPTCHA configuration).
- The 13 agreed roles: Super Admin, Admin, Commercial, Estimating, Plant, Manager, Supervisor, Engineer, Operator, office, Design Team, Client, Health & Safety.
- User search by name/email and filter by role.
- Individual application permissions with checkboxes; user overrides take precedence over role defaults.
- Admin and Super Admin user management, with Super Admin-only protection for creating/assigning/editing Super Admin accounts.
- Supabase Edge Function for invitations, role/permission changes and account blocking/restoration.
- Audit history for privileged user and permission changes.
- Plant Checks saves inspection data to the new `dgs_inspections` table.
- SQL migration enabling RLS for the new V82 tables.

## Important scope and production warning

The uploaded source repository contains a small restructure prototype (login/registration, task list, user-profile demo and Plant Checks). It is **not the complete V81 production repository** and does not contain all of the previously described DGS modules or the existing V81 database schema. This package therefore provides a V82 authentication/access-control foundation and retains the supplied Plant Checks module; it cannot safely migrate or replace missing V81 modules.

The SQL migration creates V82 tables and policies. It does not automatically secure or migrate the existing V81 tables such as `public.plants`, `public.inspections`, `inspection_checks`, `defects`, `supervisor_inspections`, `senior_manager_inspections` or existing `dgs_profiles`. Those require a schema-specific migration and tested policies. Do not deploy this to the live project until the existing schema has been backed up and reconciled.

The application is not production-ready until the steps below are completed and tested. Do not use the old demo passwords. No service-role key is included in this repository.

## 1. Configure the browser client

`supabase-config.js` contains the Supabase project URL and the publishable key supplied by the project owner. A publishable key is designed for browser use; it does not grant privileged database access when RLS is correctly configured.

Set `TURNSTILE_SITE_KEY` in `supabase-config.js` to the Cloudflare Turnstile **site key**. Never put the Turnstile secret key in this file.

## 2. Apply the V82 SQL migration to a development project first

Review `supabase/migrations/202612020001_v82_security_user_management.sql`, back up the database, and run it in the Supabase SQL Editor on a non-production project first. Reconcile naming and existing tables before applying to a project that already has V81 tables.

After the first trusted user has signed up and their profile row exists, promote that account manually in SQL Editor:

```sql
update public.dgs_profiles
set role = 'Super Admin', status = 'active'
where email = 'YOUR-ADMIN-EMAIL';
```

Replace the email with the actual trusted administrator address. Do not expose the first Super Admin bootstrap to public registration.

## 3. Deploy the Edge Function

Deploy `supabase/functions/dgs-admin/index.ts` as the `dgs-admin` function. Supabase Edge Functions need the project environment values available server-side:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

The service-role key must be stored only as an Edge Function secret. Never add it to `supabase-config.js`, GitHub source, browser storage or client code.

The function validates the caller's JWT and checks their active profile role before using the service-role client.

## 4. Configure Supabase Auth

In Supabase Authentication settings:

- Enable email/password authentication.
- Configure production Site URL and allowed redirect URLs for the deployed DGS domain.
- Configure email confirmation and a production SMTP provider.
- Enable CAPTCHA protection and configure Cloudflare Turnstile with the Turnstile secret key in the Supabase dashboard.
- Ensure the Turnstile site key in `supabase-config.js` matches the configured widget.

The password reset flow redirects to the current app URL with `?reset=1`; that URL must be allowed in Supabase redirect settings.

## 5. Test before deployment

Use a separate test project and test at least:

1. Registration, email confirmation and pending approval.
2. Password reset and password update.
3. CAPTCHA success, failure and expiry.
4. Super Admin and Admin user management.
5. Admin cannot create/promote or edit Super Admin accounts.
6. Role defaults and per-user permission overrides.
7. Blocked users cannot sign in or continue using an existing session.
8. RLS denies direct unauthorised reads/writes even if a user manually calls the Supabase API.
9. Audit entries are created for invitations, role/permission changes and account status changes.
10. Plant inspection rows are stored in Supabase and cannot be written by users without Plant Checks permission.

## Local preview

Serve the repository over HTTP (ES modules require this):

```bash
python -m http.server 8000
```

Then open `http://localhost:8000`.

## Deploying

Deploy this package to a separate V82 development branch/site. Keep V81 live until the full V81 source, database schema, Edge Functions, security policies and all existing modules have been migrated and acceptance-tested.
