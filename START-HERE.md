# AURYN Web 18

**Private source for local review · December 21, 2026**

This archive pairs with Native 18. It is based on Web 17. It does not change the live deployment or enroll any account. Keep secrets in your private environment. Review the differences against your deployed revision before publishing.

## What changed

- Shared dark surfaces, secondary text, accents and gain/loss colors follow the iOS palette. The delivery screen groups the two new opt-ins and explains when they become available.
- A holding move uses the previous close, separately for each eligible USD stock. A 5% move in either direction can trigger once per direction per stock and New York date. Lots are combined. An optional closing email identifies leaders, laggards and how many stocks rose or fell.
- The scheduler shares quotes and rotates larger portfolios. Partial results show their coverage and omit the weighted change. Existing options include the morning briefing, a combined portfolio decline threshold and quiet hours.
- Alert processing checks access, channel permission, the verified mailbox and the queue lease. The privacy migration cancels queued mail when an address changes and removes pending portfolio alerts when consent is withdrawn. A message already handed to a provider cannot be recalled.
- Research calculations are unchanged from Web 17. No additional data service is required. Coverage, the timing window and the shared delivery budget can limit observations.

## Before activation

Use [the installation guide](ALERTS.md) and [test instructions](TEST-ALERTS.md). For a pilot already running both December 20 migrations, apply only `supabase/migrations/202612210001_alert_privacy.sql` after backing up and reviewing your database. Keep the existing schedule. Verify the website first and then check the same account in Native 18.

## Local verification · December 21, 2026

| Check | Result |
| --- | --- |
| Node 24 test run | 2,907 passed, zero failed and zero skipped. The focused alert suites passed all 32 tests. |
| Production build | Next.js compiled and type-checked the site. The build warned that its ESLint plugin was absent. Targeted ESLint with zero warnings allowed and formatting checks passed. |
| API and delivery | The built notification routes and API suites passed with simulated users, upstream data and delivery. Production isolation checks covered 103 traces. |
| Upgrade | Applied the new privacy migration twice in an isolated PGlite database with existing rows. Verified read receipts, subscription changes, pending delivery cancellation, deduplication and account boundaries. |
| Alerts | Tested exact ±5% boundaries, a smaller move that rounds to 5%, repeated lots, direction changes, partial coverage, expired quotes, consent and withdrawn leases. All 72 symbols in a larger test portfolio were covered within three scans across the tested intervals. |
| Browser | Chromium checked 150 states across 24 local demonstration routes at 320, 390, 768 and 1,180 CSS pixels. Each width covered eight primary research sections. No page-level overflow or uncaught page error was detected in the completed run. An earlier attempt stopped after a browser crash. The separate delivery fixture passed keyboard and layout checks in both themes at four widths. |

Local fixtures cannot verify real sign-in, live feeds, actual receipt of push and email, Safari or the native Apple build. Some nested panels were sampled. The results do not cover every dropdown combination or account state. API credentials and the installed scheduler remain outside this archive.

## Reproduce the checks

With Node 24, run `npm ci`, `npm run verify`, `npm run test:api`, then `node scripts/test-notification-routes.mjs`. Use local fixture values only. No production secrets are needed for these checks.

For layout checks, run `AURYN_ENABLE_PREVIEW=true npx next dev -H 127.0.0.1 -p 3720` locally. With Python Playwright and Chromium installed, run `python3 scripts/review-responsive.py` in a separate terminal. The script records page widths and screenshots, including issues for manual inspection. `python3 scripts/review-delivery.py` tests email and browser controls with local stubs. Set CHROMIUM to your browser executable if Playwright does not have a bundled browser. Keep preview flags out of deployed environments.

## Shared calculations

Both archives use the v8 growth-review rule introduced on the web in release 17. With at least 20% comparable revenue growth, a failed business check can lead to **Review** with contributions paused. Actual funding distress, deterioration or insolvency still takes priority. This rule uses the report evidence for each company. No symbol is whitelisted. A P4 price zone alone does not establish that a company is eligible for contributions.

The website now uses the same report cutoff, exchange session, currency and completed observations as the native calculator for the affected technical studies. The paired source comparison covered 42 fixed reports with and without a position. All 84 decisions, contribution multiples and explanations matched, as did 6,826 reported statement numbers. Missing inputs can yield a matching unavailable result. This checks two implementations against identical inputs. It does not verify market providers, all securities or the currently deployed site.

The apps still have separate presentation code. Run the paired comparison whenever a model changes, before shipping the corresponding app and website together. From the extracted native directory with Node 24, run `node Review/VerifySharedModels.mjs /path/to/extracted-web`. Web 18 already includes the changes in the older parity patch.

## Email and push

[Follow the short test guide](TEST-ALERTS.md). No credentials, subscriptions, live database objects or scheduled jobs were changed for this handoff. The browser delivery fixture uses an in-memory queue. An Apple-signed build, server credentials and device registration are still required for native notifications.
