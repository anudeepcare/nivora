# AURYN 34 • Start here

Source candidate only. This guide supersedes earlier navigation and report instructions. Keep production unchanged until staging passes. Back up configuration and retain the previous packages.

## Web first

Use Node 24. Run npm ci, npm run build, npm test. Use the existing environment setup in START-30.md. No new database migration for 34. Check prior migrations and provider credentials before testing. Use a separate preview Supabase project for isolation. Deploy web first. The authenticated research route with ?format=equity-pdf must return the matching symbol, asOf and base64 PDF. This calls research again and normal limits apply.

## Supabase dashboard

In Authentication → URL Configuration use the actual web origin as Site URL. For production the expected origin is https://www.auryninvest.com. Add the matching URLs for each environment in its own project.
- https://www.auryninvest.com/auth/callback
- https://www.auryninvest.com/auth/callback?next=/reset-password
- com.auryninvest.companion://auth/callback
- com.auryninvest.companion.staging://auth/callback for the project used by the staging app
- For an isolated web preview use the same two web paths under https://staging.auryninvest.com.

In Authentication enable email confirmation if required. Back up the existing email templates. Paste the complete HTML from web ZIP supabase/templates/confirmation.html into Confirm signup and recovery.html into Reset password. Subjects are “Confirm your AURYN account” and “Reset your AURYN password”. Preserve both template variables. Check SMTP sender, disable link rewriting and verify delivery with a test mailbox. Keep SUPABASE_SERVICE_ROLE_KEY server-only. Test a fresh sign-up, confirmation, logout, reset, new password login and an expired or reused link. Use the same browser for web requests. In the native app try the code instead of the link on a separate fresh request. Check redirects return to the correct environment.

## Ask and reports

Local answers use available evidence and supported topics. Online answers require a confirmed eligible account, AURYN_AI_ENABLED=true, OPENAI_MODEL and OPENAI_API_KEY on the web server. Model use may cost money. Leave disabled for local-only testing. Do not ship provider keys in the client. Check permission, decline, cancellation, timeout and missing evidence. Ask about NVDA, APP, NBIS, IREN and CIFR. Check changing the company clears prior answers. A symbol outside coverage must never receive another company's answer.

Compare Research PDF on web and iOS for the same snapshot and account. Test profitable, loss-making and newly listed companies. Verify filing dates, fiscal periods, currencies, company description, scenarios, completed vs forming Pace and missing sources. Check that no private holdings or notes appear. Cases depend on available evidence. The generator does not independently research a company's competitive position or verify management guidance. Brief and demo PDFs use different paths.

## iOS

Open Auryn.xcodeproj in Xcode. The included staging scheme uses live accounts and www.auryninvest.com by design. It will not see a preview-only endpoint. To isolate it, use a local copy of Auryn/Build/Staging.xcconfig, override AURYN_ENVIRONMENT = staging, AURYN_API_HOST = staging.auryninvest.com, AURYN_PROJECT_REF and AURYN_PUBLISHABLE_KEY with the separate staging project values after includes. Verify the staging environment probe and signing. Do not change production identity. Restore config after testing.

Test on iPhone and iPad, light/dark, large type, rotation and offline. Swipe the research strip, switch via grid and use the return arrow. Scroll below the stock analysis for both PDF actions. Save to Files and open in Quick Look. Check History, Manage → Record transaction, Balances and Manage → Add holding only in a test account. Validate login and session restore on cold launch. Ship the server before the native update. Roll back the native client first if reverting the service.

## 34 acceptance checks

Install web first. iOS requests the authenticated research route with desk=1. The desk uses account-filtered evidence. On an older server, only basic local answers are available. For a confirmed AI-enabled account, test availability via the analyst endpoint and try one question. A positive availability check verifies configuration only. Provider billing, model access, rate limits and evidence review can still prevent a response. The sharing prompt remains for online requests.

On Today use Explore your stocks, search for APP, and open the investment case. Confirm the keyboard closes and no second quote summary appears. Under Research compare the overview, risk and scenario responses. Check Cash, X-ray and Stress test separately. Confirm switching accounts clears personal data. Review login on small and large screens and complete recovery with a test address.
