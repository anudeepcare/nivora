# AURYN Web and PWA · R86.8

See the [current setup and scenario guide](README.md) and [verification report](verification/r86.8/README.md).

---

## Historical project notes

# AURYN Web 22

**Before deployment** · [Set production and staging variables](ENVIRONMENTS.md) · [Configure account deletion](ACCOUNT-DELETION.md) · [iOS release checklist](APP-STORE.md)

Set AURYN_ENVIRONMENT separately for Vercel Production and Preview. Hosted builds require a matching Supabase project, its public key and a server-side service key. Keep staging disconnected from production data. This is the standalone web root or `apps/web` in the private workspace. Use a single private repository for changes. Release 22 updates the automatic quote interval to two minutes during scheduled market windows or for saved /USD pairs and 15 minutes otherwise. A user's manual preference can override the web portfolio schedule.

[Set up portfolio alerts and prepare for TestFlight](AURYN-Launch-22.md)

**Private source for local review · December 21, 2026**

## Web 22

Signed-in displays request `/api/quotes?symbols=APP&sessions=1`. Only the premarket and after-hours windows for eligible equities use the delayed extended endpoint. Quotes for dated reports and automated rules use the original request and separate cache keys. A provider can charge quote units for a secondary lookup when extended data is missing. Access denials, missing coverage and server errors have backoff handling. No new provider key is included.

The mobile and desktop quote views distinguish session changes from daily changes. Today and Portfolio use the same violet, blue and teal highlights as the paired iOS app.

## What changed

Quote times follow the device clock and locale. A trade at 10:17 AM in New York appears at 9:17 AM in Chicago. Dated closing bars retain the exchange date. The iOS account panel separates stream receipt, the last full price check and trade time. A fresh request can return the previous trade.

The alert delivery screen shows the last scan start and the latest test for each channel or device for up to 24 hours. An accepted test still needs a receipt check on the phone or in the mailbox. For new subscriptions, the initial schedule follows the device. Saved time zones persist. The server now handles scheduled early closes and holidays for the supported calendar.

## Price sessions

The stock header identifies premarket and after-hours trades when a dated observation is available. Premarket compares with the previous regular close. After-hours compares with that day's regular close. Daily movers and portfolio day changes continue to compare with the previous regular close. A percentage is withheld when its comparison price cannot be established.

During an extended session without a trade, the stock header shows the available observation and a message such as **No premarket price**. A verified Friday close remains a close before Monday's open. A day without a time remains dated. Older intraday prices still carry a warning. The display calendar uses Eastern time and scheduled [NYSE closures and short days](https://www.nyse.com/trade/hours-calendars) for 2026–2028. Review both calendars before 2029 and for unscheduled closures.

The paired server supports the existing stream and requests [EODHD delayed extended quotes](https://eodhd.com/financial-apis/live-v2-for-us-stocks-extended-quotes-2025) during the relevant windows for US stocks. Coverage depends on account access and on trades being reported. Budget limits and provider outages can restrict updates. The quote display does not change alert eligibility or replace the dated close used by valuation models.

## Portfolio updates

From **Portfolio → bell → Enable portfolio updates** on iOS or **Alerts → Enable portfolio alerts** on the web, give consent once. Allow notifications on each device that should receive push. Eligible USD stocks automatically enter and leave monitoring as your saved holdings change. Changes to the separate transaction ledger do not change your saved holdings.

- The first observed move of at least 5% up or down from the prior close can send one push per connected device each US trading day. The inbox records each eligible stock once in each direction. Additional lots count toward the same stock. Separate saved rules and tests are independent.
- New email subscribers get one AURYN closing email on covered trading days when the sender and account address are verified. It includes movers, counts and coverage. Incomplete prices suppress the weighted return. No qualifying quotes means no closing report. Existing subscribers retain their individual email settings. Choose **Closing email only** on the web or **Only the closing email** on iOS to limit emails to the closing summary.
- The preset enables automatic checks for existing rules. Users can change preferences or disconnect a device at any time. If push is unavailable, the inbox still works. Installation alone never subscribes anyone.

## Server setup

The reviewed production pilot still needs both December 21 migrations in order. Pilots already running Web 19 or 20 with both updates applied need no new migration. A release 18 pilot with the privacy migration already applied still needs `supabase/migrations/202612210002_daily_email_only.sql` before deploying Web 22. Back up the database first. Reuse the existing scheduled job. For other starting points see [the setup guide](ALERTS.md). Use [the delivery checklist](TEST-ALERTS.md) to check an eligible test account. Keep APNs and email credentials on the server. This handoff does not deploy code, change a database or send alerts.

## Local verification

| Check | Result |
| --- | --- |
| Node 24 | 2,951 passed with zero failures and zero skipped. |
| Production build | Next.js compiled and type-checked the site. The build warned that the Next.js ESLint plugin was absent. The configured ESLint and Prettier checks passed. |
| APIs | Built notification routes and API suites passed with simulated users, data and delivery. Production isolation checks covered 106 traces. |
| Queue | Web 19 verification included applying the queue migration twice in isolated PGlite. This release leaves that migration unchanged. Tests cover two iOS devices, one web device, day rollover, duplicate prevention, independent inbox events, opt-out, email suppression and null-event tests. |
| Browser | Local Chromium passed 150 state checks at 320, 390, 768 and 1,180 CSS pixels. Separate tests checked the staging banner and manifest. An isolated alert component with synthetic responses verified enrollment, local times in four time zones, and simulated push and email status. |

These checks do not establish live sign-in, provider accuracy, performance on an iPhone, Safari rendering, push receipt or mailbox delivery. The browser checks sampled nested interactions. They cannot establish that every combination of menus and account states has been exercised.

## Reproduce the checks

With Node 24, run `npm ci`, `npm run verify`, `npm run test:api`, then `node scripts/test-notification-routes.mjs`. Use local fixture values only. No production secrets are needed for these checks.

For layout checks, run `AURYN_ENABLE_PREVIEW=true npx next dev -H 127.0.0.1 -p 3720` locally. With Python Playwright and Chromium installed, run `python3 scripts/review-responsive.py` in a separate terminal. The script records page widths and screenshots, including issues for manual inspection. `python3 scripts/review-delivery.py` tests email and browser controls with local stubs. Set CHROMIUM to your browser executable if Playwright does not have a bundled browser. Keep preview flags out of deployed environments.

## Shared calculations

Both archives use the v8 growth-review rule introduced on the web in release 17. With at least 20% comparable revenue growth, a failed business check can lead to **Review** with contributions paused. Actual funding distress, deterioration or insolvency still takes priority. This rule uses the report evidence for each company. No symbol is whitelisted. A P4 price zone alone does not establish that a company is eligible for contributions.

The website now uses the same report cutoff, exchange session, currency and completed observations as the native calculator for the affected technical studies. The paired source comparison covered 42 fixed reports with and without a position. All 84 decisions, contribution multiples and explanations matched, as did 6,826 reported statement numbers. Missing inputs can yield a matching unavailable result. This checks two implementations against identical inputs. It does not verify market providers, all securities or the currently deployed site.

The apps still have separate presentation code. Run the paired comparison whenever a model changes, before shipping the corresponding app and website together. From the extracted native directory with Node 24, run `node Review/VerifySharedModels.mjs /path/to/extracted-web`. Web 22 already includes the changes in the older parity patch.

## Email and push

[Follow the short test guide](TEST-ALERTS.md). No credentials, subscriptions, live database objects or scheduled jobs were changed for this handoff. The browser delivery fixture uses an in-memory queue. An Apple-signed build, server credentials and device registration are still required for native notifications.
