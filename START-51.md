# AURYN R51

Use this guide in place of older release notes. The web ZIP contains PREPROD-PUSH.sql. The iOS ZIP contains both phone schemes. No live deployments, secrets or SQL changes were made while preparing these files.

## Preprod only

1. Review PREPROD-PUSH.sql. It creates separate auryn_stage_* tables and functions plus the auryn-staging-notifications job on the shared Supabase project. It does not replace the Production job or copy its registrations. Run it once in Supabase SQL Editor if approved. It requires the existing pg_cron and pg_net extensions.
2. In the nivora Vercel project scope AURYN_STAGING_APNS_PRIVATE_KEY to Preview, custom branch preprod only. Use a signing key permitted for the staging app and environment, preferably scoped to that app. Set matching AURYN_APNS_KEY_ID and AURYN_APNS_TEAM_ID for that branch. Leave AURYN_APNS_TOPIC unset on Preview. Keep the normal production private key variable and AURYN_ALERT_PILOT off Preview. Do not expose secrets to other preview branches. The existing AURYN_ENVIRONMENT value should be staging-live.
3. For the optional closing email, check the branch has RESEND_API_KEY and AURYN_ALERT_FROM or AURYN_SUPPORT_FROM with a verified sender. Each environment has its own delivery quota and consumes real provider capacity. No email is automatically subscribed.
4. Deploy the web ZIP on preprod. The scheduler needs HTTPS access to staging.auryninvest.com/api/jobs/notifications. A Vercel sign-in wall blocks it. The API requires a one-time scheduler ticket. Do not disable site protection globally.
5. Install the signed AURYN Staging phone build. In Alerts → Alert delivery enable this device, allow notifications, then send Test push on this device. Check the notification on the phone. Wait for the next five-minute tick and reopen delivery to inspect status. A provider acknowledgement alone cannot confirm the alert appeared.
6. Enable automatic checks and choose the holding move and closing briefing options desired. Save. Test email reports saved preferences and registration only. Real holding alerts require a qualifying move, and closing email needs eligible quotes on a covered market day.

## Production later

Keep the existing Production APNs credentials, base topic com.auryninvest.companion, AURYN_ALERT_PILOT=enabled and existing scheduler. The production app uses www.auryninvest.com and requires the matching web release. The staging SQL is not a production upgrade. Register the production app separately. Both apps can receive a notification on one phone if both are enrolled. Account, saved rules and portfolio inputs are shared. Delivery settings, alert inboxes, test receipts and device records are separate.

The automated suite exercises local database triggers, leases, opt-in, mocked Apple and email responses. It does not verify Apple signing, Vercel secrets or live receipt.
