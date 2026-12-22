# AURYN 35 • Start here
Use this guide first. Source for testing only. No deployment or live provider test was performed.

## OpenAI
Claim eligible API credits under ChatGPT Settings → Billing. Check the linked organization's grant and expiration in API Billing. Use a dedicated project key from that organization. Keep auto recharge off if you want to avoid automatic purchases. Other purchased credits can still be used after the grant. For zero API use set AURYN_AI_ENABLED=false and redeploy.

## Vercel • nivora • Settings → Environment Variables
Set these on Preview branch preprod first, then deploy the Web ZIP contents there.
- AURYN_AI_ENABLED=true
- OPENAI_MODEL=gpt-5.4-mini
- OPENAI_API_KEY from the linked project, sensitive and server only
- Leave OPENAI_FALLBACK_MODEL unset
- AURYN_ENVIRONMENT=staging
- Use isolated project values for NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY. Existing shared Preview/Production settings should be overridden for preprod only.
- Remove RESEND_API_KEY from preprod only. The staging environment guard rejects live messaging configuration. Keep production intact.
- See ENVIRONMENTS.md for all checks. Production later requires AURYN_ENVIRONMENT=production and its own Supabase settings. Never promote a compiled Preview directly.
- Economy settings apply to gpt-5.4-mini. Ask caps answer and review at 1000 and 500 output tokens, snapshot 1300 and longer reports 2200. Inputs also cost credits. These are request limits, not a billing cap. A question can make two calls. No data sent to OpenAI for local research.

## Supabase
The existing nivora project has the AI budget function and usage table. No new AI migration for this release. A fresh staging database needs the base schema and migrations including 202610170001_ai_budget.sql. Do not run the historical 202612200002 scheduler on staging.
For earlier features missing on nivora, back up first, validate on staging and review before any production changes. Run each file separately in SQL Editor in order from web supabase/migrations. Stop on errors. The alert migrations remove pending deliveries and pause existing individual email subscriptions.
1. 202612210001_alert_privacy.sql
2. 202612210002_daily_email_only.sql
3. 202612210003_signal_delivery.sql
4. 202612210004_note_history.sql
For future production push, verify APNs capability, signing and topic and set AURYN_APNS_TEAM_ID, AURYN_APNS_KEY_ID, AURYN_APNS_PRIVATE_KEY. Review ALERTS.md before enabling delivery. Smart alerts require AURYN_SMART_ALERTS=enabled and AURYN_SEC_CONTACT after migrations. Keep external delivery off during staging.
For email templates, login callbacks and native staging setup follow START-34.md below the Supabase dashboard heading. The default iOS staging scheme calls production. Override it for isolated staging tests.

## Verify
Log in with a confirmed AI-enabled test account. Open APP and check local research with no provider usage. Request cited analysis once, inspect sources and check usage. Verify Answer below prevents immediate resubmission. Change the question and verify the action returns. Repeat for NVDA or NBIS. Test disabled AI and limited accounts. Check the report with a matching ticker. Never paste secrets into chat.
