# AURYN web deployments

Both deployments use the same Next.js project. Configure Vercel variables separately in **Settings → Environment Variables**. Expose the Vercel system variables, including `VERCEL_ENV`. Rebuild the same tested commit for Production so it gets the correct public configuration. Never reassign a compiled Preview to a production domain.

| Setting | Staging | Production |
| --- | --- | --- |
| Vercel target | Preview, branch `preprod` | Production, branch `main` |
| Intended host | `staging.auryninvest.com` | `www.auryninvest.com` |
| `AURYN_ENVIRONMENT` | `staging` | `production` |
| `AURYN_APP_URL` if configured | `https://staging.auryninvest.com` | `https://www.auryninvest.com` |
| `NEXT_PUBLIC_SUPABASE_URL` | Separate test project on `https://<ref>.supabase.co` | `https://culqkfmyqfpcuklonnog.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Test project's public key | Live project's public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only, test project | Server only, live project |
| `AURYN_APNS_TOPIC` | `com.auryninvest.companion.staging` or unset | `com.auryninvest.companion` |
| `AURYN_ALERT_PILOT` | `disabled` | `enabled` only for a configured, tested pilot |

## Set up Staging once

1. Provision an isolated Supabase project and set up the same schema with fictional test data. Set its Site URL to the staging origin. Allow the staging web callbacks and `com.auryninvest.companion.staging://auth/callback`. Use separate test users and administrator IDs. Test authentication with controlled email accounts. Supabase sends authentication messages independently of app alerts.
2. Exclude `202612200002_alerts_schedule.sql` from staging provisioning. That historical migration schedules calls to the production notification dispatcher. Check for hard-coded destinations in any other scheduler or seed script before applying it. Do not copy live user rows, keys, devices or cron jobs. Leave paper execution and scheduling off.
3. Set the variables above for trusted Preview builds. Scope credentials to the intended branch. Remove inherited delivery credentials, including `RESEND_API_KEY`, `AURYN_VAPID_PRIVATE_KEY` and `AURYN_APNS_PRIVATE_KEY`. Disable support mail, live billing and live payment keys. Use Stripe test mode only. Preview rejects live settings. Its alert transports stay disabled. For actual push testing, use the production app through TestFlight and an approved pilot account.
4. Assign the staging domain to the preprod branch in Vercel. Make sure the native client can reach the endpoint over HTTPS without a browser-only Vercel sign-in. Do not ship protection-bypass secrets in the app. Keep application authentication on all private routes.
5. Verify each host's `GET /api/environment` response before logging in. The contract version is 1. The environment label, Supabase project reference and bundle identifier must match the intended iOS scheme. A 503 means a configuration mismatch. The probe checks public routing, not account access, secret validity, schema state or actual message delivery.

For a local sample run, leave the hosted variables unset and run `npm ci`, then `npm run dev` with Node 24. A local probe returns `local` with blank project and bundle identifiers. Run `node --experimental-strip-types --test tests/deployment-contract.test.mjs` to exercise both hosted configurations without contacting services.
