# Shared alerts and portfolio correction

This is a source handoff. No remote changes have been made. Replace the prior source in a clean worktree after reviewing your local changes. Do not apply PREPROD-PUSH.sql or create a second scheduler. Older setup guides for isolated projects do not apply to the live shared configuration.

The existing production service needs the updated API and dispatcher before native staging registration can work. Review and deploy the web changes through your release process first. The preprod web service forwards authenticated notification requests only from the configured live preprod branch. Both signed iOS builds use the same production delivery API with distinct app topics. Keep the existing shared scheduler and production credentials. Device registration is per installation. Signing in alone doesn't enable push.

Release gate after authorized deployment
1. Confirm the signed-in settings request returns automatic, portfolio and iOS capabilities for an eligible account. Check provider configuration if iOS is unavailable. Verify the shared scheduler is running.
2. On each physical installation enable this device. Confirm two separate device registrations. Send one test per build and verify receipt on the correct app. Check one scheduled event and email receipt separately. Provider acceptance alone is insufficient.
3. Confirm Today labels incomplete coverage. A daily comparison at or below half or at or above twice the reference is withheld, including genuine extremes. Verify corporate actions separately. No positions or cost bases are rewritten.

Local tests use simulated transports. Device signing, live provider credentials, scheduler delivery and receipts still require verification.
