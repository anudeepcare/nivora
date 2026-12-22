# AURYN account deletion

This release starts deletion inside the app. The operator completes each request. No live data is removed by these screens or tests.

## Before enabling

- Use the support inbox migrations in this web tree, a working owner account and a server-only service role. The existing support RPC stores requests. No extra migration is needed.
- Assign someone to check the owner inbox and complete requests. Set `AURYN_DELETION_DAYS` separately on staging and production to the **actual number of calendar days** the operator can commit to. Use a positive whole number within applicable requirements. Unset or invalid values block new requests. Redeploy the corresponding web build. Never put a service role key in iOS or any public variable.
- Confirm the privacy notice, retention rules, billing and vendor deletion procedures before public release. Test with a disposable staging account first. Sign in with a verified email outside preview or the offline sample. On iOS go to **Account → Delete account**. On web go to **Settings → Account → Delete account**. Both show the address and processing window before a separate confirmation. Dismissing makes no request. Confirm on one platform and reopen on the other to verify the same pending reference.
- Check owner inbox access even when email is off. This endpoint does not send a completion message. Existing support retries can send an ordinary acknowledgement when enabled. Never rely on that as evidence of fulfillment.

## Fulfill each request

1. Check **Support inbox → Privacy concern** daily. The reserved page label reads **Account deletion · N days**. Use the original creation date and this original window even after a configuration change. Confirm the saved server-only record's `sender_hash` is `account-deletion:` followed by the authenticated user UUID. Public contact records cannot set that field or label. Use the UUID for all cleanup. Never delete based on text, email or screenshot alone.
2. Verify the request belongs to the intended account and environment. Mark **In progress**. Address billing and any subscriptions, revoke active sessions and provider authorizations as appropriate, and stop notifications, device delivery and scheduled jobs. Keep the verified contact for completion. Follow applicable retention requirements, including backups and third-party processors.
3. Remove user content and associated records across the web and native app's shared services, storage and authentication. Check that removal has actually completed. Retain only records that must legally be kept. Do not confuse disabling access, clearing saved holdings or resolving a support ticket with deletion.
4. Confirm completion to the verified address within the disclosed time. Explain any required retention. Resolve the request and apply the approved retention policy to support records too. If operators cannot complete this process, hold public release.

## Local checks

Run `node --experimental-strip-types --test tests/account-deletion.test.mjs` from the web root. These tests exercise the route with in-memory account and database fixtures. They never send email or delete a real account.
