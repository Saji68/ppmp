# PPMP cloud release 2.1 — validation

Validated on 2026-11-02 against the supplied Performance-Plan.zip source.

## Build and static checks

- Node.js 24.22.1.
- Next.js 15.5.28, @opennextjs/cloudflare 1.20.15, Wrangler 4.156.1.
- TypeScript: `npm run typecheck` passed.
- Six regression tests: `npm run test:cloud` passed. Coverage includes URL validation, local Docker HTTP compatibility, cloud URL requirements, Tehran date rendering and existing scrypt password compatibility.
- `npm run cf:build` passed without database credentials or a live database.
- `wrangler deploy --dry-run` passed with the custom streaming entrypoint; compressed Worker bundle approximately 1.81 MiB.
- Both GitHub workflow files parsed successfully.

## Local integration checks

The built Worker ran in real workerd through Wrangler's local runtime. Its PostgreSQL connection used a temporary PGlite TCP test server. PGlite's single backend required serialization of extended-protocol sequences in the test harness to simulate multiple PostgreSQL clients correctly. This test harness is not part of the delivered application.

Verified:

- Both migrations apply to an empty database; rerunning them is safe.
- All 21 application tables exist with RLS enabled; the `anon` role cannot read admin data.
- Initialization creates the administrator and public base URL without loading demo data.
- Rerunning initialization does not change an existing administrator password.
- Export/import round trip preserves all row values, IDs, link tokens and password hashes in 19 application tables. Existing sessions and rate-limit counters are intentionally excluded.
- Import into a nonempty target is rejected without committing changes.
- The Worker health endpoint reaches the database.
- Real browser login, repeated navigation and the settings, employees, cycles, analytics and reports pages work.
- The browser in Asia/Tehran reports no client-side JavaScript errors.
- An unauthenticated browser can open a valid personal evaluation link, load targets/questions and submit a response; persistence is checked in the database.
- A different evaluator identity is rejected; unauthenticated admin API access is rejected.
- Excel export produces a readable workbook with Vazirmatn formatting; a small uploaded workbook passes the import inspection step.
- Request database pools close after the response stream completes or is cancelled.

## Persian guide

The standalone HTML includes its Vazirmatn font files as data URLs. Checked in Chromium at desktop width 1440px and mobile width 390px: fonts loaded, no page-level horizontal overflow, and no JavaScript errors. The local 64-character random-key generator works. The guide can be printed from the browser.

## Remaining deployment checks

No real Cloudflare, GitHub or Supabase account was changed. No live Supabase TLS connection, real-domain DNS/certificate setup, paid/free quota behavior, production workload or geographic network accessibility was tested. Complete the live checklist in the Persian HTML guide after configuring your accounts and deploying. The local integration checks do not replace those account-specific checks.
