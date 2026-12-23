# AURYN Studio R65 — private development candidate
2026-12-23

## Objective
Fewer screens to traverse for the same decision, closer alignment across financial metrics, useful density without cramming text, and a distinct AURYN brand. Footnte is a benchmark for workflow and presentation, not a template to copy or a source of valuation truth. Existing account/session, saved holdings, billing, alert and Pace policy remain intact. New display work is not certified for production.

## Review coverage and implementation matrix
Footnte individually reviewed: stock overview, forecasts, financials, valuation, insider activity, earnings, chart builder, earnings and cash-flow projection tools, quick compare, research landing, earnings calendar, heatmap, watchlist, portfolio entry, Super Investors directory and Berkshire manager overview/holdings/activity navigation. The portfolio was empty in the available session, so a populated account's complete history/workflow and private preferences were not verified. No account content modified. Six live stock pages were compared in R64 (see docs/R64-RESEARCH-RESET.md).

| Workflow | R65 handling | Remaining verification |
|---|---|---|
| Public home and product guide | New branded compact hero; interactive Atlas/Pace/Portfolio/Radar method preview, existing full guide and public links | Actual desktop/mobile render, public route flow |
| Pricing, about, methodology, legal, reliability, track record, contact | Existing pages retained; not rewritten | Screen-by-screen visual polish |
| Sign-in, create account, forgot password and reset | New shared access palette, branded story, compact forms; original submit/provider/recovery handlers retained | Live auth and recovery, mobile keyboard behavior |
| Today: News, Following, Markets, Review/Calendar | Shared workspace density and title treatment; all content and tools retained | Populated and empty states; reducing content repetition in the remaining legacy briefing |
| Research landing and global ticker search | Compact following/holdings table, direct ticker entry, Chart lab, Heatmap, Earnings calendar, Super Investors; global search unchanged | Search keyboard, cross-listing, saved users |
| Stock Overview | New single compact decision/Atlas/analyst strip, price history, dense financial metrics, scenarios, trends, expandable source evidence; holding vs entry action separately stated | Actual render and data reconciliation by company |
| Forecasts | Direct visible tab; existing provider targets, reported/forecast figures, analyst recommendations | Dated revision history, fully aligned consensus provider, estimate accuracy |
| Financials | Existing statement and operating history/funding views; shared styling, Overview trend period controls | Comprehensive normalized statement review, capex component reconciliation |
| Valuation | One Atlas model for Overview and Valuation; method table, post-filing P/E samples, ratios, explicit earnings/cash-flow projection calculator and funded scenario inputs | Validate actual forecasts and historical split-adjusted EPS, peer multiple comparisons |
| Pace | Existing policy and signals preserved, entry and holding decision explicit in Overview; timing separate from model value | Independent monthly DCA out-of-sample comparison, no guarantee of matching Footnte |
| Ownership | Direct visible tab, existing company-specific institutional, insider, government and other evidence retained | Individual data providers, source coverage |
| Activity | Direct visible tab, existing news/earnings/filings and calendar retained | Links, freshness and expanded screens |
| Technicals, Indicators, Options | Direct visible tabs, no research-tools dropdown | Detailed visual and behavior testing |
| Chart builder | Chart lab supports up to four selected stocks, seven financial measures, annual/quarterly/TTM, source currency and exact table, separate axes; existing comparison tools preserved | Cross-company common axis/period alignment, more measures, exports |
| Calculators | Explicit EPS or FCF/share forward sensitivity and annual dilution, detailed funded scenario model; existing professional workbench remains | Financial assumptions and user workflow validation |
| Quick Compare | Existing full side-by-side Compare retained, accessible from Research | Atlas canonical model integration on every row |
| Screener/Discover | Existing universe screens, filters, market options/trackers/mood/alternative indexes/earnings/insiders/summary/ETF screens kept; heatmap and manager directory directly available | Filter coverage and navigation UX |
| Heatmap | Actual watchlist and holdings quotes grouped by sector with equal tiles; large-cap market screener results, equal or market-cap area, day or 1Y, reported coverage and date, exact table; no invented index membership | Full SPY/QQQ/DIA constituent/sector coverage, other periods, export; market-cap size only on screen data |
| Super Investors | Direct directory multiple reported manager profiles via SentiSense; dated holdings, eight-quarter history, institutional quarterly and activist position data; no fabricated holdings | Featured manager list and full allocation visuals, current/prior quarter alignment and provider completeness |
| Watchlist | Existing table/filters/notes/alerts/review retained; cached qualifying Atlas model value in same row | Canonical server-side valuation for all tickers, column customization |
| Portfolio | Holdings default, compact top-five allocation with actual weights; ledger, performance, allocation, transactions, balances, risk, exposure, alerts all still accessible | Full populated account and broker sync visual verification |
| Account, Settings, plans, alerts, Ask AURYN, Strategy lab, paper trading, owner/admin, help and release notes | Existing links, logical handlers and entitlement boundaries preserved, shared workspace style | Individual page-by-page redesign and native parity |
| Native iOS | No changes to Swift source or distribution | Verification on both platforms |

## Data-provider policy
`lib/provider-routing.ts` only selects EODHD. `lib/providers.ts` explicitly disables Twelve Data and fails old Twelve calls rather than contacting it. No new paid provider dependency was added. SentiSense remains the existing provider for institutional/market research endpoints. Check actual production and staging configuration/coverage before cancelling any service.

## Independent real market observations
`verification/r65-twelve-data-quotes-20261223.json` records **50 actual** independently retrieved US-listed USD price/previous-close observations from December 23, 2026 at 12:31 PM Central (not synthetic). All returned usable prices, unique tickers and consistent percent-change arithmetic. Previous close matched the six previously observed Footnte prices to a cent. This is **only** price-layer evidence. It does not show 50 full cross-provider valuation comparisons or validate EODHD on all 50. The earlier R64 table documents actual AURYN vs Footnte comparisons for six instruments. No attempt to reverse-engineer proprietary fair-value logic or adjust AURYN to match competitor output.

### IREN cash-flow bridge
The prior AURYN display was about -$3.454B FCF, vs Footnte -$6.147B. FY2026 AURYN must not infer total capex from a partial equipment line. IREN reports separate, mutually exclusive computer hardware and other PP&E purchases. Using disclosed figures (Q1 current rounded), TTM CFO = $2,100.418M + $529M − $142.353M = $2,487.065M. Non-overlapping equipment capex = ($2,998.006M + $2,131M − $180.307M) + ($1,335.081M + $2,693M − $100.304M) = $8,876.476M. CFO minus those two outflow lines is approximately **-$6,389.411M**, before other investing lines, so it is not identical to the competitor's FCF convention. This demonstrates the need to reconcile components with provider mapping. R65 includes an arithmetic regression and makes infrastructure FCF/valuation limitations explicit; it does not patch current API values with dated hardcoded issuer figures.
- [FY2026 10-K annual report](https://www.sec.gov/Archives/edgar/data/1878848/000114036126039453/ny20078226x3_ars.pdf#page=141)
- [Q1 FY2027 result filing](https://www.sec.gov/Archives/edgar/data/1878848/000187884826000065/irenreportsq1-fy27result.htm)
- [Q1 FY2026 quarterly filing](https://www.sec.gov/Archives/edgar/data/1878848/000187884825000081/iren-20250930.htm)

### NFLX share basis
[NFLX Q3 2026 shareholder letter](https://s22.q4cdn.com/959853165/files/doc_financials/2026/q3/FINAL-Q3-26-Shareholder-Letter.pdf) provides a split-adjusted EPS/share basis. Independent prior close was $63.20, whereas the previous AURYN chart used $63.22; investigate EODHD adjusted vs unadjusted closes. Historical earnings sample excludes suspected share count changes and uses prices following filing. That is not archival point-in-time data.

## Model policy 
Atlas R65 derives cash-flow and earnings present-value estimates independently of today's market price. It uses only qualified same-currency, same-basis inputs, distinct documented assumptions and current close as a comparison. Cash-flow proxy: trailing cash after mapped capex per reported share or dated listing bridge, growth derived from observed historical changes and capped, ten-year fade, disclosed discount and terminal growth rates, explicit annual dilution. Earnings model: dated qualifying annual estimate and historical P/E quartiles using market closes after filing, only when coverage and share basis qualify. If both qualify the equal-weight mean is displayed; otherwise only the qualified method. Missing EPS bounds use named stress assumptions, not fabricated analyst estimates. Labels undervalued/overvalued/near fair value compare the model base with the same completed close (±10% neutral band, not empirically calibrated). Atlas price differences never override the existing Pace entry rules. It is a model method experiment, not empirically calibrated, not verified intrinsic value or investment advice. Infrastructure/frontier/loss-making/funding-dependent, finance or unsupported categories need independent specialized assumptions; do not produce attractive but unjustified automatic targets. User-driven funded calculator is available.

The existing Pace engine is not rewritten: no 99.9% claim against a different accumulation algorithm, and no changes to notifications or trade decisions. Server API, legacy export, Compare/portfolio analytics and native model parity require separate integration testing. A production gate requires a genuine historical point-in-time backtest, 50 real statement and case comparisons, documented coverage/error intervals and UI pass across desktop/mobile/tablet. 

## Final candidate verification
- 109 focused regression tests passed; final TypeScript and project lint passed.
- Next.js production build exited successfully (80/80 static pages generated). Existing Next.js ESLint plugin advisory remains.
- Final local HTTP smoke: 15/15 routes returned HTTP 200. Public pages and unauthenticated shells only.
- Full regression interrupted before completion; no visual acceptance, full authenticated live-data test, or 50-company statement/valuation certification.
- Private ZIP only: no deployment, GitHub push, database modification or native rebuild.
- See verification/REPORT.json and the linked-in-folder verification logs. Historical R64 findings are retained separately. MANIFEST.sha256 is the current package integrity list; the stale baseline snapshot manifest is omitted.
