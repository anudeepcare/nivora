# AURYN · Integrity 01

This release changes data handling in Research. It keeps the current UI, model weights, pricing, provider routing and database schema. Use Node 24 at the repository root.

## Checks on every pull request

Run `npm ci` followed by `npm run test:acceptance`. The existing verification workflow calls `npm run verify` and `npm run test:api`. Verification now starts with `npm run audit:data`. The offline audit needs no market credentials. A standalone production build does not run the audit by itself.

- Verify the SHA-256 of the November 2026 feature file against the recorded study. Reproduce 995 classifier outputs and report the original differences from the reference labels separately. AHRT and BSP lack usable features. The held-out set was visible during earlier evaluations. This measures label agreement on one historical snapshot and says nothing about future returns.
- Recompute price and volume metrics for AVGO, APP and ALAB through November 6. Run the actual header function, both technical studies, the active policy for that date, the sampled Pace ladder and historical scenario engines. Earlier dates retain their original policy.
- The tests cover stale quotes, observation cutoffs, duplicate sessions, missing volume, repeated or ambiguous splits and incorrect snapshot inputs. The API tests use fixtures.

## Check captured data locally

Keep the input and output directories outside the project. Never include tokens, authorization headers, cookies or full account exports. Run from the repository root.

    npm run --silent audit:data -- /path/to/snapshot 2026-12-11 > /tmp/auryn-check.json

Supply a nonempty unique array of US ticker strings in `universe.json`. Each `raw/SYMBOL.json` must have symbol, source, exchange, USD currency, history and checks. Each history row requires time (YYYY-MM-DD), open, high, low, close and volume, all numeric except time. Use split-consistent daily prices through the date supplied. The checks object contains close, prior, volume, sma50, sma200 and rsi14. Each has a date matching the requested session and a numeric value. Prior is the previous close reported for that session. Use separate quote and indicator readings. At least 252 sessions are needed for this audit.

## Reconcile the primary feed

The companion report provides a downloadable December 11 reference file. To compare an authorized AURYN chart export, supply the same universe and save one file per symbol as `raw/SYMBOL.json` containing the requested symbol and the original response under chart. The response comes from `GET /api/chart/SYMBOL?range=5Y` in an authenticated session. Preserve the original source and range labels.

    npm run --silent audit:data -- /path/to/charts 2026-12-11 /path/to/auryn-reference.json > /tmp/auryn-primary.json

Only EODHD primary responses qualify in this mode. A stale cache or alternate provider label fails the check. The response lacks instrument metadata, so verify the requested path, listing and currency at capture. Charts are clipped to the requested date before replay. A later stock split may change adjusted history, so prefer a same-day capture or reconcile the split basis first. For a later audit supply a new reference file with source, day and rows. Each row carries symbol, exchange, currency, day and checks as above.

Exit 0 means checks passed. Exit 1 means invalid data, missing evidence or failed assertions. Exit 2 means the calculations ran but a provider difference or historical zero volume needs review. Close and prior tolerate half a cent, volume must match exactly, and SMA and RSI tolerate 0.01. Inspect unavailable entries separately. These flags do not imply a market-data error. The historical scenario replay assumes no live quote and uses noon UTC the following day as its observation cutoff. It is a close-based comparison.

## Release order

1. Review the candidate in preproduction. Compare the 12 primary chart exports. Reconcile BE with its dated quote, then inspect NBIS volume and confirm short-history omissions. Spot-check APP, BE and NBIS in Research and Watchlist on a phone and desktop. Confirm matching data basis before comparing numbers.
2. Before promotion, resolve differences affecting current readings, record explanations for older exceptions and run the full acceptance suite on the same revision. Use the existing deployment approval flow. Monitor missing histories, scenario availability, API errors and latency. Roll back to the previous deployment if valid price histories disappear or references diverge. No database rollback is required.
3. Once stable, expand to 50 then 500 symbols within provider budgets. Include recent listings, ADRs, splits and sparse history. Baseline search and research load times before tuning caches. Track first search, first follow and repeat visits using consented events before expanding onboarding.
