# AURYN 27 • Private release rehearsal

This guide supersedes the earlier alert rollout notes. Web is based on Web 22. Native is based on iOS 26, version 0.22.0 build 27. Compare with any newer changes in your repository before merging. Extract each ZIP to its own clean directory.

**The included AURYN Staging scheme uses live accounts and real saved data.** Don't use it to rehearse writes or send notifications. Normal preview deployments do not deliver alerts. Nothing in these ZIPs updates a running deployment on its own.

## 1 • Start without keys or real accounts

In the web folder with Node 24, run these commands. The notification tests use fixtures, including a local PostgreSQL-compatible instance. No real delivery is needed.

```sh
npm ci
node --experimental-strip-types --test tests/smart-monitoring.test.mjs tests/alerts-dispatch.test.mjs tests/alert-brief.test.mjs tests/alert-email.test.mjs tests/portfolio-schedule.test.mjs
npm test
npm run build
node scripts/test-notification-routes.mjs
```

On your Mac, install Xcode and a simulator runtime. In the iOS folder run

```sh
python3 Review/ContrastChecks.py
python3 Review/CheckProject.py
python3 Review/CheckLiveStaging.py
bash VERIFY.command
bash PUSH.command status
```

Open Auryn.xcodeproj. Inspect Today, Portfolio, Research and the welcome screen in both appearances on a small iPhone and iPad, portrait and landscape. Check larger text, Increase Contrast and Reduce Transparency. Check grid lines and negative values. Confirm FPS either loads the provider image or displays legible initials. Inspect a long company name, a missing logo and a stale quote. A simulator build doesn't prove Apple delivery.

## 2 • Private backend rehearsal

Use a separate, access-controlled QA project with an isolated copy of the AURYN schema, synthetic holdings and a single consenting tester. Never clone real subscribers, credentials, push tokens, jobs or queued mail. Check project IDs, origins and recipients before enabling providers. Keep paper execution disabled.

**Shortcut for the following steps.** Before adding secrets, run `bash Prepare-QA.command` once in each freshly extracted directory. Enter the same separate QA hostname in both and only the isolated project reference and public key for iOS. It creates sibling AURYN-QA-Web and AURYN-QA-iOS directories. Use those for this rehearsal. The helper makes the schedule, email-link and iOS identity substitutions described below. It does not configure the backend, validate domain ownership, change the signing identity, or deploy. Verify every destination independently. Never install over your personal AURYN app.

1. Back up first. On the test schema, install missing migrations under supabase/migrations in this order. Use 202612200001_alerts_delivery.sql, 202612210001_alert_privacy.sql, 202612210002_daily_email_only.sql and 202612210003_signal_delivery.sql. The final migration pauses individual email subscriptions, drops pending individual emails and preserves closing subscriptions. Capture preferences before migration. Turning off the feature flag will not undo the migration.
2. Follow the provider table in ALERTS.md. Use separate test secrets and verified addresses. Configure the isolated project's own Vercel production target with AURYN_ENVIRONMENT=production, AURYN_ALERT_PILOT=enabled and AURYN_SMART_ALERTS=enabled. Vercel supplies VERCEL_ENV. Do not change the real production project. Configure AURYN_SEC_CONTACT with a monitored email for direct EDGAR coverage, otherwise only the existing filing feed is used. Use licensed market keys. Configure VAPID for browser delivery and Resend for email. Keep APNs credentials server-side.
3. The included 202612200002_alerts_schedule.sql targets www.auryninvest.com. **Never run it unchanged in QA.** In a QA-only copy replace that origin with the private QA origin. Ensure the job route accepts authenticated scheduler traffic. Inspect the SQL before running it last. It schedules checks every five minutes. Ensure there is only one job. The helper also rewrites the email buttons in lib/alert-delivery.ts. Verify before clicking. Other general site links may still open live pages.
4. Sign in with a verified, admitted account with advanced, portfolio and news access. Open Alerts → Delivery & schedule. Choose Balanced, enable the watchlist, enter favorites such as APP,VST and choose 5%. Review the 3% portfolio drop, hidden previews and 10 PM–7 AM quiet hours. Choose Daily closing email separately, save and reload. Connect the browser and grant permission. Test only your own device and mailbox.
5. iOS uses Tools → Alerts → Alert delivery. The shipped host and project checks pin live identity and push uses the signed production-bundle scheme. For isolated device QA, use a private local copy of the production scheme with the QA API host, Supabase project reference and publishable key in Auryn/Build/Production.xcconfig. Match the production branch of DeploymentIdentity.host and valid in Auryn/Workspace.swift to that same QA host and project only. Keep the bundle ID, signing checks and APNs topic aligned. Verify callback URLs in the QA auth project. Never distribute that local copy. Use a dedicated test device with a clean install, a paid team and Push Notifications enabled. Confirm the signed entitlement matches sandbox for development or production for TestFlight. Allow notifications, connect, save and test in the background. Verify opening the notification, sign-out, revocation and reconnection. Without this setup, native end-to-end testing remains open.

## 3 • Pass criteria

- Hold APP twice and include it in the watchlist and favorites. One quote per symbol per scan. The automated fixture replays +3, +5, +7, +10, +6, −5, −8 percent. Expect one inbox-only entry and three push-eligible events. No individual move emails. Test a jump to 20%, quiet hours, removal from all lists and a second account for isolation.
- Essential raises ordinary stock thresholds to at least 10%. Balanced starts at your selected level. Comprehensive treats all monitored stocks as priority for additional research and filing updates. Up to 20 favorites are entered manually. Three or more routine move pushes in one scan are grouped. The six-per-device daily limit applies to routine smart pushes. Urgent moves, custom rules and channel tests are separate.
- Verify a new material headline and a new 10-K after the first successful baseline. Check original links, duplicate suppression and filing dates. Headlines are classified from text. A related story does not establish causation. Filings are notices with links, without document analysis. Check earnings, confirmed Pace, Atlas, valuation and concentration when fresh data exists.
- Scans rotate through eligible symbols under shared budgets. Two stocks per account per pass get deeper checks. Quotes, news and filings can lag or be missed. No historical backfill guarantee. Crypto has a separate overnight preference. Portfolio returns cover supported USD stocks, excluding cash, debt and crypto.
- On a covered US trading day verify one AURYN closing email at or after 4:30 PM Central. The scheduler needs usable closing quotes within 45 minutes of the close. Check incomplete coverage suppresses the overall return. No eligible prices means no report. Manual test mail remains available.
- Stop if data crosses accounts, an individual alert emails, duplicate pushes arrive or numbers disagree. Disable the pilot and smart flags, redeploy the affected QA project and stop its job with `select cron.unschedule('auryn-notifications-pilot');`. Review pending deliveries before resuming. Restore from a verified backup if migration rollback is needed.
