# AURYN 36 • Preprod with your real account

Use this guide instead of earlier release instructions. Changes are source only. No production deployment, DNS, database or credential changes have been made.

## Web first

1. In Vercel nivora Settings → Domains, add staging.auryninvest.com and assign it specifically to the preprod branch. Follow the DNS record shown by Vercel. Keep www and the root domain on production. Use this custom domain for tests. The generated preview URL is not the app host.
2. In Vercel Settings → Environment Variables add a branch override for Preview / preprod only. Set AURYN_ENVIRONMENT=staging-live. Leave Production at production. Expose Vercel system variables including VERCEL_GIT_COMMIT_REF. If AURYN_APP_URL is set for this branch, set it to https://staging.auryninvest.com.
3. Use the existing nivora Supabase URL and matching publishable and server keys for this branch. Only trusted reviewed code should have access to production credentials. Keep secrets out of untrusted previews. No new database migration for live preview. Do not copy private credentials into Xcode.
4. Keep OPENAI_API_KEY server only, OPENAI_MODEL=gpt-5.4-mini, AURYN_AI_ENABLED=true. These are existing variables. Check values privately. Research uses real quotas and online AI can spend API credits.
5. Leave delivery, live billing and paper execution disabled. Do not add APNs or VAPID private keys to preprod. Existing Resend key is unused by preview delivery. Remove it from preprod when convenient. Supabase authentication emails are separate.
6. Add these exact URLs under Supabase Authentication → URL Configuration without changing production Site URL.
https://staging.auryninvest.com/auth/callback
https://staging.auryninvest.com/auth/callback?next=/reset-password
Keep com.auryninvest.companion.staging://auth/callback and com.auryninvest.companion://auth/callback.
7. Push web files to preprod only. In a private browser open https://staging.auryninvest.com/api/environment and confirm environment staging-live, projectRef culqkfmyqfpcuklonnog and bundleId com.auryninvest.companion.staging. Stop if a Vercel sign-in page or error appears.
8. Sign in using an existing account. Check Today and Portfolio. Test APP research and one cited question. Preview middleware blocks app API portfolio mutations, job routes, billing, alert updates and administration. This is a live account, not a database sandbox. Supabase authentication changes, usage counters and direct database operations can affect real accounts. Do not test deletion, recovery or transactions with a real account.

## iPhone and iPad

Open Auryn.xcodeproj. Select AURYN Staging. For physical devices select your team under Signing & Capabilities and confirm provisioning for com.auryninvest.companion.staging. Both configurations include push entitlements, so device signing needs compatible profiles. Staging checks the endpoint above before login. Test login, portfolio, research and PDFs on phone and tablet. Push enrollment is intentionally off in live staging. AURYN Production still targets www and com.auryninvest.companion. Marketing version 0.22.0 is unchanged. Internal build 36 must be unused before any upload. Check the intended App Store version before archiving. No need to replace the pending submission to test locally.

## Later, before enabling live pushes

Use the production Apple App ID with Push Notifications enabled, a matching profile and the APNs signing key. Vercel Production needs AURYN_APNS_TEAM_ID, AURYN_APNS_KEY_ID and AURYN_APNS_PRIVATE_KEY from Apple. Keep the .p8 server only. Check AURYN_APNS_TOPIC=com.auryninvest.companion. Review ALERTS.md, test on a signed device and confirm notification permission. AURYN_ALERT_PILOT must be enabled for delivery. Smart news and filings additionally need AURYN_SMART_ALERTS=enabled and AURYN_SEC_CONTACT after the signal migration. Do not enable just to test login.

The nivora database already has the daily email policy, pending alert cancellation function, signal gate and note archive. Do not rerun the four prior SQL scripts. No migration is needed for this routing update.
