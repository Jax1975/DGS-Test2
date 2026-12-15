# DGS App V82 – Supabase integration foundation

This package upgrades the supplied `DGS-Test-main` prototype with the first V82 authentication and access-control implementation.

## Included in this package

- DGS supplied logo retained in the login and application header.
- Supabase email/password authentication using the supplied project URL and publishable key.
- Forgot-password email flow and password update screen.
- Registration creates a pending Operator profile; administrator approval is required.
- CAPTCHA removed from this temporary test build.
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

The application is not production-ready until the steps below are completed and tested. No service-role key is included in this repository.

## Temporary test login settings

This test build has the CAPTCHA widget and client-side CAPTCHA token checks removed. Login, registration and password reset now accept exactly six numeric digits. This is intentionally insecure and is for an isolated test environment only.

Supabase Auth also has server-side password and CAPTCHA settings. In the Supabase dashboard for this **test project only**, disable Auth CAPTCHA and set the minimum password length to 6 if the project allows it. If Supabase rejects six-digit passwords, its Auth password policy must be adjusted; changing the browser form alone cannot override Supabase's server-side policy.

The requested `1111` password is not embedded as a universal Admin bypass. Set it only on the designated test Admin Auth account through Supabase's authenticated user administration after identifying that account. Do not use `1111` or six-digit passwords in production.

## 1. Configure the browser client

`supabase-config.js` contains the Supabase project URL and the publishable key supplied by the project owner. A publishable key is designed for browser use; it does not grant privileged database access when RLS is correctly configured.

CAPTCHA is disabled in this temporary test build.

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
- For this temporary test build, keep Auth CAPTCHA disabled in the test project only.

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


## Company Handbook module (V82 test build)

This update adds the first employee and administrator handbook screens.

- Admins can upload a PDF (maximum 50 MB), enter a revision number, issue date, notes and acknowledgement deadline, then publish it.
- Publishing calls the `dgs-admin` Edge Function, which verifies the signed-in administrator and invokes the database publishing function using the server-side service role.
- Publishing creates a mandatory task and in-app notification for each active non-Client profile.
- Employees can open the latest PDF through a short-lived signed URL and acknowledge only revisions assigned to their own account.
- Acknowledgements are written through the Edge Function and the database function; there is no client-side insert permission.
- Admins can view a current-revision completion report.
- Newly activated non-Client employees are assigned the current revision by the database trigger.

### Deploying this update

1. Replace the files in the V82 test repository with the contents of this ZIP. Do not replace the live V81 repository.
2. Commit and push the changes so GitHub Pages publishes the updated `app.js`.
3. Deploy the updated `supabase/functions/dgs-admin/index.ts` to the V82 Supabase project as the `dgs-admin` Edge Function.
4. Confirm the Edge Function is configured with the same server-side service-role secret used by the currently working V82 `dgs-admin` deployment. Never put a service-role key in `supabase-config.js` or any browser file.
5. Test with an administrator account and a non-production sample PDF before uploading the real handbook.

The SQL migration `DGS-V82-Company-Handbook.sql` must already have been applied to V82. This module assumes the `dgs_notifications` table has the columns defined by that migration (`user_id`, `title`, `message`, `app_key`, `related_id`, `read_at`, `created_at`). Verify the table schema if `dgs_notifications` existed before the migration.

### Current limitations to test

- In-app notifications are shown on the Dashboard; push/email notifications are not configured.
- The first release targets active non-Client profiles as employees.
- Acknowledgement records are permanent and are not editable from the app.
- V82 remains a test build, not a production-ready replacement for V81.
<!-- Trigger Pages rebuild -->
