> Read START-27.md first. Release 27 replaces individual alert emails with opt-in closing summaries. Earlier enrollment and migration steps below are historical.

# AURYN alert pilot

**Production pilot only.** Staging uses isolated test data with outbound delivery disabled. Review [environment variables](ENVIRONMENTS.md) first.

[Set up portfolio alerts and prepare for TestFlight](AURYN-Launch-22.md)

**Web 22 and Native 22** use the same account, rules, inbox and server. The archives contain no delivery credentials. Installing them subscribes nobody.

## Portfolio updates

From **Portfolio → bell → Enable portfolio updates** on iOS or **Alerts → Enable portfolio alerts** on the web, give consent once. Allow notifications on each device that should receive push. Eligible USD stocks automatically enter and leave monitoring as your saved holdings change. Changes to the separate transaction ledger do not change your saved holdings.

- The first observed move of at least 5% up or down from the prior close can send one push per connected device each US trading day. The inbox records each eligible stock once in each direction. Additional lots count toward the same stock. Separate saved rules and tests are independent.
- New email subscribers get one AURYN closing email on covered trading days when the sender and account address are verified. It includes movers, counts and coverage. Incomplete prices suppress the weighted return. No qualifying quotes means no closing report. Existing subscribers retain their individual email settings. Choose **Closing email only** on the web or **Only the closing email** on iOS to limit emails to the closing summary.
- The preset enables automatic checks for existing rules. Users can change preferences or disconnect a device at any time. If push is unavailable, the inbox still works. Installation alone never subscribes anyone.

## Upgrade an existing pilot

1. Check the migration history and back up the database. If the December 20 migrations are installed, apply `supabase/migrations/202612210001_alert_privacy.sql` if missing. Then apply `supabase/migrations/202612210002_daily_email_only.sql` from Web 22. Release 18 pilots with the privacy migration already in place need only the second file.
2. Deploy Web 22 to the intended environment after the database upgrade. Reuse the existing schedule, verified sender and signing configuration. Check the test account before rolling out Native 22. An older server does not offer one-step enrollment.
3. The new trigger restricts newly queued move pushes per device and removes pending individual emails for closing-only users. It preserves inbox history, test messages and existing custom rules. Messages already handed to a provider cannot be recalled.

Review the web changes privately against the current deployment before release. Confirm routine alerts, cancellation and one verified address with the steps in [TEST-ALERTS.md](TEST-ALERTS.md). Keep private keys out of Xcode. Check push on a signed device.

## 1. First installation on an AURYN database

1. Extract the web ZIP into a clean directory with `package.json` at its root. Reconcile any newer site changes before deployment. Preserve the existing Supabase, access controls, licensed market feeds, and server settings. Keep the service role key on the server.
2. Back up the existing Supabase database. In the project's SQL editor, apply `supabase/migrations/202612200001_alerts_delivery.sql` then `supabase/migrations/202612210001_alert_privacy.sql`, then `supabase/migrations/202612210002_daily_email_only.sql` before enabling the schedule. It assumes AURYN's existing schema, including the alert events table. It also provides the quota shared with support mail. Do not replay historical migrations on an existing project.
3. Use Node 24. Run `npm ci`, then `npm run build`. For an isolated check, run `npm run test:api` and `node scripts/test-notification-routes.mjs` after building. They use fixtures. Run `node --test --test-concurrency=4 tests/*.test.mjs` for the full suite.
4. Set the following in Vercel's **Production** environment. Keep private values out of source, screenshots and the iOS project. Configure only the channels you intend to test.

| Setting                                             | Value                                                                                                                                                       |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AURYN_ALERT_PILOT`                                 | `enabled` to activate. The server also requires Vercel's production environment.                                                                            |
| `RESEND_API_KEY`                                    | Server API key for the existing Resend account                                                                                                              |
| `AURYN_ALERT_FROM`                                  | Verified sender email. Falls back to `AURYN_SUPPORT_FROM` if unset.                                                                                         |
| `AURYN_VAPID_PUBLIC_KEY`, `AURYN_VAPID_PRIVATE_KEY` | Matching Web Push key pair. Reuse an existing pair. For a new deployment run `./node_modules/.bin/web-push generate-vapid-keys` once in a private terminal. |
| `AURYN_VAPID_SUBJECT`                               | An operator contact such as `mailto:support@auryninvest.com`                                                                                                |
| `AURYN_APNS_TEAM_ID`, `AURYN_APNS_KEY_ID`           | Apple Developer Team ID and APNs signing key ID                                                                                                             |
| `AURYN_APNS_PRIVATE_KEY`                            | Entire .p8 signing key as a multiline server secret, including its header and footer                                                                        |
| `AURYN_APNS_TOPIC`                                  | `com.auryninvest.companion` for the included target. Must match the signed bundle ID.                                                                       |

5. Deploy the updated website to the existing project. Confirm the domain **www.auryninvest.com** is yours and serves that deployment directly. Check that the signed-in Alerts page shows the expected delivery options. Preview and local environments do not send real notifications.
6. Only then run `supabase/migrations/202612200002_alerts_schedule.sql` in the same Supabase project. It enables pg_cron and pg_net and checks for work every five minutes. It sends a short-lived, single-use ticket only to `https://www.auryninvest.com/api/jobs/notifications`. If your canonical host differs, update that destination and the clients' corresponding links before setup. No public cron password is needed.

## 2. Connect the iPhone or iPad

- Web Push and email can be tested separately while you set up Apple signing.
- In your paid Apple Developer team enable **Push Notifications** on the app identifier. Create or reuse an APNs signing key permitted for the intended environments. Store it only in the server settings above. Redeploy after changing Vercel settings.
- Push signing is configured in the project. Open `Auryn.xcodeproj`, choose **AURYN Production**, select your signing team and refresh provisioning profiles. Install a Debug build on your iPhone. Debug uses the APNs sandbox. Use a distribution-signed Release build for TestFlight or the App Store and production APNs.
- The simulator skips APNs registration. For a personal team without push, close Xcode and run `bash PUSH.command disable`. Re-enable with `bash PUSH.command enable` before archiving with a paid team. This local command does not change the live server.

## 3. Test with your own account

1. Use one entitled account with a verified email. Open **Alerts → Delivery & schedule** on the website or **Tools → Alerts → Alert delivery** on iOS. Use the portfolio preset above or save individual settings. Each person opts in once.
2. Choose **Enable on this device** and accept the permission prompt. On an iPhone using the web app, add the HTTPS site to the Home Screen and open it from there first. If permission was denied, change it in system settings.
3. Confirm a test email and a test notification to your own registered device. They queue for dispatch. Allow at least one five-minute cycle. Background the native app, tap the notification and check the inbox after unlocking. A successful queue response only confirms receipt by the server. Verify delivery in the actual mailbox and on the device.
4. For a 10% decline choose **Daily drop**, enter a stock symbol and enter **10**. The basis is the previous close. This checks observed moves and can miss a temporary crossing. Use a fixed price rule for a dollar threshold. News uses recent headlines. Analyst and insider news are headline filters. Pace uses completed periods and Atlas uses score changes. Their first observations establish baselines.
5. Test quiet hours and disconnect. A device can also be removed remotely. Sign out when giving up a device. If you sign out offline, remove that device from another signed-in session when online. Hidden previews are the default.

## 4. Operate the pilot

- Email is metered across this application's alerts, tests and support sends, up to **100 per UTC day and 3,000 per UTC month**. A provider attempt can consume a slot even if it fails. Other applications using the same account can consume provider quota independently. Review provider, hosting and market-data usage during the pilot. No paid plan upgrade is included.
- The scheduler rotates up to eight accounts per run, with up to twelve rules per account and a shared work budget. Timing depends on feed freshness, provider access, retries and quiet hours. The 8 AM local briefing summarizes the previous 24 hours. Portfolio decline checks require complete, fresh eligible USD equity coverage.
- For delivery counts, use the Supabase SQL editor. Do not share tokens, private keys, queue payloads or personal data.

```sql
select channel, status, count(*) as messages
from public.auryn_notify_queue
group by channel, status
order by channel, status;
```

- To pause the pilot, set `AURYN_ALERT_PILOT=disabled` and redeploy. Stop scheduled checks with `select cron.unschedule('auryn-notifications-pilot');`. Review any waiting deliveries before restarting. Already accepted messages may still arrive.

## Verification boundary

The local web build, automated regression suite and mock delivery checks exercise the shared logic. Swift syntax and project checks do not establish an Xcode build. Apple signing, a real APNs token, browser and email delivery, the production schedule and locked-device handling need an end-to-end test on the configured deployment. Native 15's optional research parity patch is historical and separate from this alert update.
