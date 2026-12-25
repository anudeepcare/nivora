# R87.0 — Ask AURYN verification

## Changes

- Preserve authorized dated source records, model-derived metrics and deterministic cash-flow calculations when AI configuration, provider generation, model review, the monthly AI reservation or daily AI authorization is unavailable. Failed authorization does not initiate an AI provider request. Return a clear `recordNotice` without leaking database errors; keep the existing authentication, feature gates, research quota, rate limits and provider quota.
- Enforce the independently configurable financial-statements feature: AI permission alone cannot disclose disabled statement records.
- Optional issuer-only internet research checks permitted publisher headlines and SEC filing metadata. Reject unrelated headlines, even when tagged solely with the selected ticker, if issuer identity is available. Normalize filing form names and prefer verified direct primary-document links over duplicate accession directories.
- When a real identifying contact is configured, resolve the SEC issuer via EODHD's CIK plus matching SEC submissions CIK and ticker, then retrieve up to three bounded excerpts of the latest eligible periodic filing. Validate exact HTTPS SEC host, accession, document path, dates, redirect policy and provenance. Use the existing shared request-limit mechanism at two Ask SEC HTTP requests per second, with a bounded public filing cache. No private question text is sent to SEC or the market-data sources. News remains headline-only; excerpts are not evidence of full-document or current-event review.
- Show Atlas's published method, sensitivity classification, scenario range and research date; distinguish reported financial basis and period from provider record dates. Preserve source links. The web question pane is keyed to the account and ticker and aborts in-flight requests on cancellation/unmount; the server may already have counted an AI attempt.

## Verification

Command executed from web:
```sh
node --experimental-strip-types --test tests/ask*.test.mjs tests/r869-ask-web.test.mjs tests/r87-ask-release.test.mjs tests/ai-provider-request.test.mjs
```

**134 tests passed; 0 failed.** This includes the earlier Ask route/UI integrations and four new release regressions covering SEC primary-document resolution and excerpts, wrong issuer/malformed paths/contact/rate denial, disabled/failed AI allowance and generation authorization, and independent financials entitlement. Existing tests' mocked hooks were updated to accommodate the keyed component and cancellable request; existing behavior assertions were retained.

Focused ESLint and Prettier checks passed. A concurrent standalone full TypeScript command was killed by the environment, with no compiler result; rely on the consolidated release build/typecheck separately.

## Deployment and limits

Set a genuine SEC contact through `AURYN_SEC_CONTACT` (email) or `SEC_USER_AGENT` (identifying user agent including an email, not a placeholder). The production shared request-limit RPC (`auryn_request_allow`) and existing AI allowance RPC must already be installed. No schema changes were made by this patch. Keep `AURYN_AI_ENABLED`, `OPENAI_MODEL` and provider keys server-side; enable only when configured and authorized. AI remains bounded issuer research, not an unrestricted browser/research agent, and no trading-command or private-portfolio question is sent as search input. AI claims require valid citations and an automated second review, which is fallible; no guaranteed accuracy or live entitlement/credential verification is claimed here. The tests exercised actual parsing, validation, and mocked transport, not production OpenAI, SEC, or EODHD endpoints. Existing monthly and daily AI caps remain independent.

Official SEC references checked for the direct-source integration:
- https://www.sec.gov/search-filings/edgar-application-programming-interfaces
- https://www.sec.gov/about/developer-resources
