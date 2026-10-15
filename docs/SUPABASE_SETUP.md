# Supabase setup for Nextin

Remote PostgreSQL connections verify TLS certificates and the connection hostname. Locally, set `DATABASE_SSL_CA_PATH` to the downloaded CA file. On Vercel, set the server-only `DATABASE_SSL_CA` environment variable to the full PEM certificate contents (including BEGIN/END lines); this takes precedence over the local path. Do not deploy a local Windows path or commit the certificate. Never disable verification. Prefer the Session pooler on port 5432 when the direct endpoint is IPv6-only. Migration review and database tests are described in [MIGRATIONS.md](MIGRATIONS.md).

Use a real Supabase project for Auth and PostgreSQL. Do not paste credentials into chat or source control. Copy `.env.example` to the ignored `.env.local` and fill in actual values.

## Required environment

| Variable                               | Where to obtain it                                                        | Exposure                                             |
| -------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | Supabase project Connect dialog: Project URL                              | Public                                               |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Connect dialog/API keys: publishable key                                  | Public; never substitute a secret/service-role key   |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`        | Legacy anon key, only if no publishable key                               | Public legacy alternative                            |
| `DATABASE_URL`                         | Connect dialog: PostgreSQL connection string with actual password and SSL | Server only                                          |
| `MIGRATION_DATABASE_URL`               | Optional direct/session connection when runtime uses transaction pooling  | Server only                                          |
| `APP_URL`                              | `http://localhost:3000` locally; your actual HTTPS origin on deployment   | Canonical origin for auth callbacks and public links |
| `TEST_DATABASE_URL`                    | Separate disposable PostgreSQL database used only by integration tests    | Test only; never a production database               |

For initial setup, a session pooler URL is suitable when the development machine cannot access the direct IPv6 connection. Runtime may use the transaction pooler with prepared statements disabled. Migrations need a direct or session connection. The implementation must not log connection URLs or passwords. No Supabase service-role key is required for the organizer flow.

## Authentication settings

1. Enable email/password sign-in and signup in Supabase Auth.
2. Enable email confirmation. The app must never treat an unverified email account as a verified organizer.
3. Set the local Auth Site URL to `http://localhost:3000`.
4. Allow `http://localhost:3000/auth/callback` as a redirect URL. Add only real deployment/preview URLs when known.
5. Keep the default Supabase confirmation email template. Signup uses the SSR client's PKCE flow with an `emailRedirectTo` URL pointing to `/auth/callback`. The confirmation link verifies the email at Supabase and redirects back with a code; the callback exchanges that code for a cookie session.

Complete confirmation in the browser where signup started so the PKCE verifier cookie is available. If confirmation happens in another browser or the verifier expires, email may be confirmed but automatic sign-in cannot finish. The app must show a useful error and allow normal password sign-in; it must never bypass PKCE. A token-hash verification endpoint may support future custom templates, but is not required or assumed configured for the MVP.

Invalid, expired, or replayed callback codes must not grant access. Internal redirect destinations are allowlisted; request-supplied hosts are not used as canonical origins.

Supabase's default email delivery is restricted and intended for testing; configure custom SMTP for real users and verify provider limits before release. Live signup verification needs access to an actual allowed test mailbox.

## Database setup

Confirm whether the chosen project is empty or contains existing tables before applying migrations. Reviewed migrations will create only Nextin's own tables/types/policies; Supabase owns `auth.users`. The drops owner foreign key references that existing Auth table.

Migrations must be version controlled and applied from the CLI only after configuration and target authorization. Do not use untracked dashboard SQL edits as the schema source of truth. Never run integration-test fixture setup or cleanup against the application's live database.

## Admission scheduling

After reviewed Day 4 migrations and visitor UI verification, enable Dashboard →
Integrations → Cron (`pg_cron`). Review and install `nextin-admission`, schedule
`* * * * *`, command `select public.nextin_admission_tick()`:

```sh
npm run cron:install
npm run cron:status
```

The install command updates only the named job owned by the connected database
role; it never enables an extension. Verify `active`, `expectedCommand` and a
`succeeded` execution. No HTTP scheduler credential is required. The configured
development project and offline expiry have been verified; production requires
its own reviewed installation. Keep the database default READ COMMITTED; admission
writes under other isolation fail closed. Default offer TTL is 300 seconds, bounded
per drop to 1–3600, affecting new offers only. See [Day 4](DAY_4.md) for timing,
recovery, scope-safe tests and limitations.

## Deployment

Add the actual variables to Vercel environment settings. Keep the database URL server-side, set `APP_URL` to the deployment's actual HTTPS origin, and align Supabase Site URL/redirect settings. Do not invent a production hostname. Local builds without credentials may render a configuration-unavailable sign-in state; that is not a working authenticated deployment.

## References

- [Supabase SSR clients and verified sessions](https://supabase.com/docs/guides/auth/server-side/creating-a-client)
- [Supabase Next.js auth quickstart](https://supabase.com/docs/guides/auth/quickstarts/nextjs)
- [Supabase database connections and pooling](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Drizzle migrations](https://orm.drizzle.team/docs/migrations)
