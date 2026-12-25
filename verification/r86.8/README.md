# AURYN R86.8 · Private release review

25 December 2026 · Web and PWA 1.1.0-rc.2 · iOS 0.22.0 (56)

**For internal testing.** No live environment, account or store listing was changed. Pair the web API and the native calculator from this release. The in-app release identifier is auryn-studio-20261225-hotfix8-r86-8. Earlier review folders describe earlier builds.

## What changed

The R86.2 calculator reproduced both screenshot estimates to the cent using saved Dec 24 closes and an illustrative retrieval time on Dec 25 at 07:30 UTC. That establishes a reproducible case. It cannot identify the exact build on a device.

| Company | Screenshot | R86.7 | R86.8 | Why it moved |
| --- | ---: | ---: | ---: | --- |
| Meta Platforms | $514.79 | $668.99 | $668.90 | Capital spending had compressed cash margins. The recovery scenario from R86.7 uses prior positive years. Keeping margins flat yields a much lower cash estimate. |
| AppLovin | $439.96 | $458.74 | $458.68 | The older method reduced the earnings multiple more sharply after a jump in expected earnings. Both releases use the same historical earnings observations. |

- R86.8 discounts from the selected price date. In a two-time replay with the same evidence, unrounded values changed for 471 stocks in the old build and zero in this build. Subsequent filings or forecasts can still change a value.
- A gap above 60% relative to the lower estimate triggers high sensitivity in either direction. Of 161 older wide gaps, 66 carried firm labels. All 154 current wide gaps are flagged. The ratio threshold is a design choice. Pace cannot treat a sensitive estimate as sufficient confirmation of an entry.
- The information control shows a separate calculation of what the price implies. For 328 eligible stocks it solves for initial cash growth under the cash model and its terminal fade. For 64 eligible financial companies it calculates the return on equity implied by price to book, using sustainable growth plus price to book times the difference between required return and growth. Required returns of 9%, 10% and 11% and long-run growth of 2.5% are illustrative. This diagnostic does not set fair value.
- The alternative compensation test substitutes a cash charge for stock awards with flat share count to avoid charging dilution twice. Of 188 published comparisons, 20 changed valuation bands. Seven published cases flagged more recent financial reports. A cash flow proxy based on operating cash less capital spending may differ from issuer figures that also deduct finance lease principal.
- The new filing checks can reconcile missing currency labels against matching historical statements and skip invalid duplicate periods. Six reporting periods changed. Unresolved cases remain visible as limitations. The native Ask and methodology paths now respect publication restrictions.

## Scope and results

| Check | Outcome |
| --- | --- |
| Web | 3,382 tests passed with no failures or skips. Production build, local API checks and PWA upgrade from R86.7 passed. |
| Stock records | 64 portfolio-linked symbols available in the saved review plus 600 other stocks. This does not establish current holdings or balances. |
| Valuation | 500 of 664 published. Of those, 386 carry high sensitivity. Another 6 were withheld and 158 lacked a numeric base. |
| Calculations | [664 original records and 664 renamed copies](shocks.json) matched between web and bundled iOS JavaScript. No reversals in 1,836 cash changes, of which 1,830 were comparable after publication checks. |
| Decisions | [First 250](decisions250.json) and [remaining 414](decisions414.json) matched on 1,328 owner and potential entry checks under Node. Overview and valuation also rendered on all 664 samples. |
| Technical readings | [10,612 matched](technicals.json) across 16 measures using separate calculations. Twelve readings lacked sufficient history. |
| Statement feeds | [EODHD and SentiSense](cross-feed.json) provided 2,424 comparable quarterly amounts across 505 symbols. 2,403 identical, 5 within tolerance and 16 outside across 13 symbols. Tolerance is the larger of $1 million and 1% of the larger magnitude. Period dates may differ by up to 14 days. Definitions and shared inputs limit what agreement establishes. |

## Review of financial statement differences

The first pass flagged 17 comparisons across 14 companies. An income figure exactly reversed all preceding quarters of the same fiscal year. The signed amount on the cash flow statement and the continuing operations line both contradicted it. The [filed AIG statement](https://www.sec.gov/Archives/edgar/data/5272/000000527226000104/aig-20260930.htm) confirmed $849 million in net income. A narrow rule checks the fiscal sequence, exact cancellation, currency, matching filing dates, prior income and cash statements, consistent alternative amounts and possible adjustments. It preserves the original when the required evidence is incomplete. The reconciled provider fact identifies its source fields. This is a reconciliation heuristic. Matching lines from one feed can share errors.

All 664 records were regenerated and compared. Only the quarterly income fact described above changed in this final step. It changed the two Pace actions and left the Atlas valuation unchanged. The aggregate decision counts incorporate that change. The matching [valuation](shocks-recheck.json), [indicator](technicals-recheck.json), [decision](decisions-recheck.json) and screen checks were repeated on the changed record. The other 663 records were identical to the inputs from the full run.

[Testing the remaining feed differences](feed-impact.json) moved four base estimates to the cent. No action or valuation label changed. The test substitutes only the disputed fields on a copy, holding annual data and other observations fixed. For cash flow, implied spending is operating cash less the alternate figure. A given definition may leave out investments in software, leased equipment or instruments. The separately supplied private report contains the exceptions and issuer links. No automatic cross-provider replacement takes place. This offline test does not monitor live data.

## Comparison design

The [summary](summary.json) uses 1,156 archived estimates from nine sites for 210 companies. The reference is each stock's median eligible site value. The score is the median across stocks of the absolute difference divided by the reference. Each source contributes at most one positive USD value per stock. The comparison report links to the source pages. Live pages can change.

For the 101 stocks with at least three matching quotes and Dec 24 observation dates, the median gap was 23.72% for R86.2, 20.90% for R86.7 and 20.90% for R86.8. Fifteen still differ by more than 50%. All three newly sampled stocks moved farther away than in R86.2. Do not extrapolate this sample to the whole market.

The [fixed groups](head-to-head.json) score Atlas and each named site against the remaining sites, excluding both contestants. All six quote matches exist for 30 companies, but each includes a later observation. Only four sites match both date and close on the same 17 names. Public models differ and may use shared inputs. This sample informed development and cannot establish forecast accuracy. No competitor estimate is an input to the app.

## Reproduction

Use Node 24 with the matching iOS project extracted alongside the web project. Use authorized local Research JSON maps and statement exports for the offline studies. The source archives exclude account data and raw study feeds.

```sh
npm ci
node --experimental-strip-types --test --test-concurrency=6 tests/*.test.mjs
npm run build
node --experimental-strip-types verification/r86.7/check-indicators.mjs ../ios/Auryn/Calculations.js research.json
node --experimental-strip-types verification/r86.6/check-shocks.mjs ../ios/Auryn/Calculations.js research.json
node --experimental-strip-types verification/r86.6/decision-gates.mjs ../ios/Auryn/Calculations.js research.json
node verification/r86.8/cross-feed.mjs samples research.json
node --experimental-strip-types verification/r86.8/review-differences.mjs samples research.json
```

The final command returns 2 when a feed is missing, coverage is incomplete or a difference needs review. This was the expected outcome in this run. Set `--private` immediately before the sample directory to print issuer-level differences. Keep that output on the local machine. Each input named SYMBOL.sample must contain a JSON array with metadata followed by the matching get_financials export.

## Before launch

Resolve the statement differences against issuer filings, verify rights for each displayed field, and test actual data delivery during a regular session. Use an isolated account to check login, logout, entitlements, alerts and recovery. Run VERIFY.command on a Mac with Xcode and test signed iPhone and iPad builds. Local JavaScript tests and syntax parsing cannot establish Apple runtime or distribution behavior. See the [prior launch checklist](../r86.7/README.md#before-a-customer-launch).

## Method references

- [Mauboussin and Rappaport, Expectations Investing](https://www.expectationsinvesting.com/the-book)
- [Damodaran on terminal reinvestment](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/valquestions/termvalueexreturns.htm) and [cash flow adjustments](https://pages.stern.nyu.edu/~adamodar/pdfiles/blog/FreeCF.pdf)
- [Koller, Goedhart and Wessels, Valuation](https://www.mckinsey.com/capabilities/strategy-and-corporate-finance/our-insights/valuation-measuring-and-managing-the-value-of-companies/)
- [CFA Institute on cash flow valuation](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/free-cash-flow-valuation)
- [AppLovin Q3 issuer reconciliation](https://investors.applovin.com/news/news-details/2026/AppLovin-Announces-Third-Quarter-2026-Financial-Results/) and [Meta September filing](https://www.sec.gov/Archives/edgar/data/1326801/000162828026066773/meta-20260930.htm)
