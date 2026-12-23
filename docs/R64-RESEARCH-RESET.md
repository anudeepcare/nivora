# AURYN R64 — research and reliability candidate (2026-12-23)
## Objective
AURYN should make the decision, timing, valuation evidence and portfolio context understandable in one stop. Footnte is a workflow benchmark, not a source of truth or a design to copy. Preserve AURYN's original visual identity, Pace policy, Atlas evidence and current feature gates.
## Implemented in this candidate
- Research: one five-destination navigation (Overview, Financials, Valuation, Pace, Activity), plus a single Research tools selector for forecasts, technicals, ownership, indicators and options. Existing feature access and deep links are preserved. Decision, price history, dated scenarios and business metrics are prioritized on the overview.
- Overview uses a single financial presentation contract in lib/research-accuracy.ts. It compares the selected same-currency reporting period, reconciles free cash flow as operating cash less absolute capex, distinguishes missing from zero, checks same-period conflicts, and flags discrepancies with a provider TTM revenue headline. The raw provider market cap is not presented as reconciled if reconciliation fails. These checks are not independent financial audits.
- Historical volatility ranges are explicitly separated from fundamental Bear/Base/Bull values; price-anchored sensitivity is named as such. Analyst targets remain separate. No model parameters have been changed to match another site.
- Portfolio: default Holdings, with separate selectable Performance and Allocation views on all widths; optional history is not fetched until requested. Existing editing, recording, balances and exposure features remain reachable.
- AURYN Pace policy unchanged. Existing Atlas evidence object provides decision and context. The redesign is not a replacement of AURYN's entire data ingestion infrastructure or native iOS client.
## Live read-only benchmark: six stocks checked
Observed in signed-in AURYN and Footnte research pages during the December 23 session. Not a synchronized provider-level audit; quotes are market closes as displayed. Rounded values may differ due to field definitions, filing periods, shares outstanding, currency, corporate actions or source freshness. All USD.

| Ticker | AURYN / Footnte close | AURYN / Footnte market cap | AURYN / Footnte TTM revenue | AURYN / Footnte TTM FCF | AURYN / Footnte analyst target |
|---|---:|---:|---:|---:|---:|
| NBIS | 93.03 / 93.03 | 27.2B / 22.4B | 2.2B / 2.2B | -12.4B / -12.4B | 218.27 / 281.30 |
| IREN | 12.34 / 12.34 | 5.2B / 5.2B | 694.7M / 695M | -3.454B / -6.147B | 48.15 / 57.91 |
| APP | 497.60 / 497.60 | 164.9B / 150.0B | 7.6B / 7.6B | 4.9B / 4.9B | 490.69 / 478.33 |
| NFLX | 63.22 / 63.20 | 259.5B / 265.3B | 49.7B / 49.7B | 11.4B / 11.4B | 83.24 / 86.00 |
| ZETA | 38.05 / 38.05 | 9.7B / 9.4B | 1.7B / 1.7B | 260.3M / 260M | 42.79 / 40.21 |
| FPS | 23.56 / 23.56 | 7.2B / 6.5B | 1.6B / 1.6B | 101.3M / 101M | 38.00 / 50.33 |

| Ticker | AURYN old displayed bear/base/bull | AURYN range type | Footnte displayed fair value |
|---|---|---|---|
| NBIS | 34.24 / 92.66 / 250.76 | Historical price variability | 176.38 |
| IREN | 4.66 / 12.15 / 31.71 | Historical price variability | Not available |
| APP | 426.76 / 634.04 / 843.90 | Conditional EPS price sensitivity | 1000.22 |
| NFLX | 11.48 / 22.92 / 39.38 | Conservative cash-flow model | 101.53 |
| ZETA | 34.97 / 44.87 / 57.12 | Model scenarios | 76.67 |
| FPS | 22.04 / 30.55 / 43.02 | Model scenarios | 40.97 |

These are observations from the prior live app, not output from the new candidate. The comparator's fair-value method is proprietary; its number is not verified fair value. IREN cash flow requires a statement-level bridge; stock market caps require share-count and listing normalization; NFLX requires an assumption, split and share-count audit, not copying the competitor's answer. Close agreement is not sufficient to validate a forecast. The larger live-browser batch timed out without verified results.
## 50 controlled regression cases (synthetic, NOT 50 live securities)
tests/research-accuracy-r64.test.mjs runs ten different failure/financial scenarios across 50 ticker labels; the input is a modified synthetic Microsoft preview fixture each time. The matrix checks financial arithmetic, negative cash flow, capex sign handling, missing inputs, same-period conflicts, currency mismatch, prior period coverage and ordered positive scenarios. It does not measure forecast or market-data accuracy. Do not market this as a 50-stock live benchmark.
## Ground-up accuracy engine: next release gate
1. Establish a point-in-time security identity (exchange, listing, reporting currency, share class, corporate actions) and common observed-at dates. Use explicit sources and no future lookahead.
2. Audit 50 real tickers from the mixed sector/size universe in the regression test. Pull official filings and issuer releases; compare price, shares, market cap, revenue, operating earnings, cash flow, capex, EPS and analyst evidence. Retain source periods and evidence links. Investigate provider mismatches instead of adjusting values to the comparator.
3. Define model eligibility by economic profile: profitable compounding, cyclical normalized earnings, high-growth unprofitable, pre-revenue projects, financial institutions and ETFs. Use appropriate models and dilution/debt/funding, not one universal multiple. Keep confidence separate from valuation. Withhold targets when critical inputs fail.
4. Calibrate the model using frozen historical observations and out-of-sample outcomes. Record horizon, error, interval coverage, abstention and performance vs simple baselines. Include point-in-time revisions, delisted securities, splits, data gaps and regime shifts. Evaluate Pace separately against explicit DCA rules including actual contribution schedules, transaction friction, drawdown and cash drag.
5. One canonical financial and scenario API contract across Today, Research, Watchlist, Portfolio, notifications, Ask and native. Current candidate implements the new contract only in the research overview; remaining surfaces need parity testing.
6. Conduct full responsive browser testing of every feature, compare full legacy test suite, verify access control and data freshness. Require a clean release gate and private staging sign-off before any production deployment. 
## Release caveat
This private source package is a development candidate, not an approved production release. No GitHub push, production deploy or database change was performed. Browser rendering of the candidate could not be verified because the local Chromium executable was absent. Native iOS, broad Atlas/Pace calibration, provider-by-provider normalization and full cross-app redesign remain pending.

## Verification summary
- 50/50 synthetic reliability cases passed.
- 90/90 targeted tests passed, including the 50-case matrix, scenario compatibility, source-disclosure and portfolio composition tests. Some structural assertions were updated to reflect the intentionally changed navigation and the test harness was updated to mount the new overview.
- Earlier broad suite: 3,040 passed / 25 failed of 3,065 tests, before the subsequent targeted fixes. Multiple failures assert the previous navigation/overview contract; one existing portfolio phone-row assertion also failed. The full suite was not rerun after the targeted fixes; it is not certified green.
- TypeScript and lint passed on the initial candidate; a final verification pass is required on the packaged revision.
