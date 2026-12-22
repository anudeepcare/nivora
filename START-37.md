# AURYN 37

Use this guide instead of the older setup instructions. The preprod branch already has the web patch. No change to environment variables or database migrations is needed for this update.

Web test at https://staging.auryninvest.com. For iOS open Auryn.xcodeproj and run AURYN Staging. Both use the existing live account. Portfolio edits, notes, preferences and account changes can affect real data. Test by reading your portfolio first. AI requests can consume credits.

Staging and Production now open the same landing experience. Sample access is optional on both. Preprod checks the staging server identity before sign-in. The separate staging application ID cannot use the production push topic. Use a production-signed installation for push testing. Stripe checkout, outgoing support mail, scheduled jobs and push delivery depend on production services. The build no longer rejects shared flags alone. Keep live Stripe secrets on production only.

If testing web OAuth or reset links, confirm these exact staging URLs in Supabase redirect settings.
https://staging.auryninvest.com/auth/callback
https://staging.auryninvest.com/auth/callback?next=/reset-password

Internal build 37, marketing version 0.22.0. No App Store submission changes. Xcode compilation, real account and push checks still required.
