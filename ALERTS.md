# AURYN alert pilot

**Web 18 and Native 18** use the same account, rules, inbox and server. The archives contain no delivery credentials. Installing them subscribes nobody.

## Upgrade an existing pilot

Check the migration history and back up the database. If the two December 20 alert migrations are already installed, review and apply only `supabase/migrations/202612210001_alert_privacy.sql` from Web 18 before enabling the updated server. It restricts event edits to read receipts, keeps the closing brief off the push queue and discards pending deliveries when consent changes. Reuse the existing job, secrets and verified email sender. No second schedule is needed.

Review the web changes privately against the current deployment before release. Confirm routine alerts, cancellation and one verified address with the steps in [TEST-ALERTS.md](TEST-ALERTS.md). Keep private keys out of Xcode. Check push on a signed device.

## 1. First installation on an AURYN database

1. Extract the web ZIP into a clean directory with `package.json` at its root. Reconcile any newer site changes before deployment. Preserve the existing Supabase, access controls, licensed market feeds, and server settings. Keep the service role key on the server.
2. Back up the existing Supabase database. In the project's SQL editor, apply `supabase/migrations/202612200001_alerts_delivery.sql` followed by `supabase/migrations/202612210001_alert_privacy.sql` before enabling the schedule. It assumes AURYN's existing schema, including the alert events table. It also provides the quota shared with support mail. Do not replay historical migrations on an existing project.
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
- Close Xcode, open Terminal in the extracted native folder and run `bash PUSH.command enable`. Open `Auryn.xcodeproj`, select your signing team and refresh provisioning profiles. Install a Debug build on your iPhone. Debug uses the APNs sandbox. Use a distribution-signed Release build for TestFlight or the App Store and production APNs.
- Push signing starts off so ordinary simulator and personal-team builds can open. Run `bash PUSH.command disable` to undo the signing change. This local command does not change the live server.

## 3. Test with your own account

1. Use one entitled account with a verified email. Open **Alerts → Delivery & schedule** on the website or **Tools → Alerts → Alert delivery** on iOS. Turn on automatic checks, select the channels you want and save. Each person opts in individually.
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
