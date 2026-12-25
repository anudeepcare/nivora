# AURYN R86.1 · Private verification

24 December 2026 close · Web and PWA 1.1.0-rc.2 · iOS 0.22.0 (49)

Open AURYN-R86.1-250-Stocks.html in the combined download. Search by ticker and expand a row for inputs, price basis, decision and comparison. “Behind price” lists tickers whose median historical error exceeded the unchanged-price benchmark. The HTML file works offline. The accompanying JSON, scripts and screenshots are under verification/r86 in the web project. The ZIP omits older verification JPEGs, dependencies, private provider exports and secrets.

## R86.1 summary

All 250 stocks were replayed with the same policy and closing date. Compared with R86, 106 calculated valuation ranges changed, 42 valuation statuses changed and 25 entry decisions changed. Raw technical zones were unchanged. The calculation checks establish reproducibility. They do not establish a success rate for trades or forecasts.

### Forward fundamentals

- EODHD supplied the dated annual estimates. All 188 EPS inputs and 13 revenue inputs matched the original snapshots and the independent scenario calculation. In 30 cases the nearest fiscal year was used, in 171 the following fiscal year was used. None of those fiscal years ended less than 90 days from the observation. The snapshots were one to two days old. Individual analyst revision dates cannot be inferred from snapshot dates.
- 239 stocks had two annual USD estimates. Forecast context appears separately from the specific inputs used. 12 stocks had only a cash-flow model, and 37 lacked support for any Atlas model. The 40 analyst-only displays include three additional publication exclusions. See forward-inputs.json for the exact dates and figures. Earnings calls are not ingested automatically. Guidance revisions can be reflected as providers update their estimates.
- Trailing P/E now uses the settled price over dated positive trailing EPS, with 208 eligible tickers. Forward P/E uses same-close qualified next-12-month EPS, with 220 eligible tickers. Adjusted forward EPS and reported diluted EPS can have different accounting bases. The NTM statistic is separate from the fiscal-year forecast used by Atlas.
- APP used a $505.65 close and $20.8355 fiscal 2027 EPS. Its annual mean EPS and sales forecasts grew 27.8% and 26.5% from fiscal 2026 to fiscal 2027. The cash model separately starts with observed FCF and sales growth. Its first-year growth of 45.1% is a model assumption and exceeds the 26.5% sales estimate. Earnings $393.35 plus cash $558.18 at equal weights give a $475.76 base before rounding. Bear $197.18 and bull $742.30. High sensitivity reflects opposing evidence. Pace waited for technical confirmation. The earlier $437.05 intermediate result used a 25% first-year cap.

### Cash and decision rules

- The cash model projects from trailing per-share cash, using year-over-year sales growth limited to ±25% and a ten-year fade. A first year above 25% requires two profitable cash-positive periods. The increase is limited to the lower of observed cash and sales growth and 50%. Later growth rates follow the ordinary fade, starting from the adjusted year-one level. Bear retains a separate stress. The 50% ceiling is a policy choice. It has no claim to statistical optimality.
- Growth above 40% requires eligible earnings support for a cash model. This added 15 cash estimates to R86. Twelve contributed to the blend. Three served only as sensitivity checks. When the larger method exceeds 2.5 times the smaller, earnings remain primary. Opposing earnings and cash estimates outside the ±10% band prevented valuation confirmation on 28 stocks. Seventeen used the blend and eleven used earnings alone. See changes-861.json.
- The free cash flow growth diagnostic covers 1,774 overlapping annual windows for 183 profitable companies. Median absolute errors in percentage points were 25.823 under R86, 22.741 under R86.1 and 23.656 with flat FCF. On the latest window per issuer, R86.1 scored 28.708 versus 28.057 flat. The latest statement vintages may include revisions. This diagnostic informed development and is not an untouched test. It excludes discount rates, dilution and the price forecast. The oracle rows in cash-bridge.json use realized future sales only for comparison and never enter the product.

## External comparison

Google Finance supplied 189 dated closing-price observations and Yahoo Finance filled another 59 for Dec 24. Of those 248, 245 matched to the displayed precision and two were half-cent ties. BNY differed by $0.10 on Yahoo. SRE and DOCU lacked a direct public observation for the session. Their two approved provider closes agreed. Archived public search results are snapshots.

The verification file has 249 observations from Footnte and 231 numeric Footnte fair values. CBOE had no lookup result. All 249 observed reference prices matched EODHD to within half a cent. 207 price-aligned tickers had comparable current and prior calculated Atlas and Footnte valuations. The median absolute distance as a percentage of Footnte moved from 36.65% to 36.49%. 63 moved closer and 43 moved farther away. Of 72 eligible directional Atlas labels, 27 were opposite the band calculated from Footnte's value. These figures measure disagreement. They cannot establish which company is more accurate. Provider fiscal bases, timestamp, adjustment policy and analyst sets can differ. See external-reference.json for the data and exceptions. No external site feeds the production algorithm.

## Earnings and timing policy

Atlas now keeps positive trailing earnings observations outside the old 3–100× band. Extreme multiples once caused the model to skip recent quarters and rely on older earnings. Current extreme or sparse observations trigger a sensitivity flag. Stale trailing data cannot silently stand in for a missing current period. A report dated up to seven days before a standardized quarter end requires a later matching statement filing and uses the first close after that filing. This corrected the COST alignment and added three matched windows at each horizon in this diagnostic.

The earnings model normalizes historical EPS toward the latest trailing year, limits isolated log multiples with a median-based dispersion measure and gives older observations half the weight every 1.5 reports. It blends the latest adjusted post-report P/E with the robust historical center. The blend coefficient moves linearly from 100% at three months to 75% at a year and stays within those bounds unless an outlier warrants less. The center itself includes the latest observation. Sales keeps its historical center. The model uses dated annual estimates and discounts scenarios at 13%, 10% and 9%. Bounds can include explicit stresses. Cash-flow estimates use a separate path. These are conditional model outputs. Analyst targets remain separate.

Pace uses the eligible zone, business checks, trend and valuation to explain entry and holder actions. A confirmed accumulation zone can support an entry independently of an Atlas discount. Six of 27 Buy readings were explicitly labeled “Pace only · Valuation unconfirmed” (BAC, ETN, GOOGL, MS, TMUS and UBER). No expensive reading triggered Buy. The policy was not loosened to increase Buy counts. See decision-check.json for all 250 decisions.

## Matched historical comparison

Median absolute percentage error in the post-report price test. Lower is better.

| Horizon | Tickers | Windows | R85 rule | R86.1 | Last price | R86.1 wins / ties / losses vs price |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| One report | 191 | 719 | 14.196% | 11.068% | 10.935% | 25 / 657 / 37 |
| Four reports | 176 | 676 | 22.833% | 21.847% | 22.108% | 323 / 0 / 353 |

Among windows where R85 lost to the unchanged-price benchmark, R86.1 cut error in 452 of 459 one-report windows and 374 of 387 four-report windows. This selects past misses and cannot establish overall accuracy. Across all matched windows, mean errors were 14.99% vs 14.33% and 28.83% vs 28.68%, respectively, in favor of unchanged price. In the original cohort the four-report median rose from 24.014% to 25.026% across 97 windows, versus 25.504% for unchanged price. In the expansion cohort the four-report median fell from 22.811% to 21.455%, versus 21.292% for unchanged price. The pooled median advantage is small.

The fixed grid in selection.json uses endpoints before 2026. The diagnostic uses 2026 endpoints, including outcomes reviewed during development. It replays the R85 formula on common starting windows and compares post-report prices holding starting EPS constant. It isolates the P/E fit. It excludes forecast EPS changes, discounting, DCF, sales, intra-year interpolation and trading actions. Short-horizon ties occur by design. Positive earnings requirements, revised vendor history, current universe selection and overlapping windows limit inference. This is retrospective development evidence. An untouched prospective test of stored full forecasts, future returns and downside coverage remains outstanding. See audit.json and paired-errors.json.

## Provider and numerical checks

- Replayed 250 stored EODHD and SentiSense records for the same close. All 250 closing prices agreed within half a cent. No new paid feeds were used. The audit does not test current upstream uptime.
- Python recalculated 338 sets of three scenarios on 213 modeled stocks within $0.000001. These include 188 earnings, 137 cash-flow and 13 sales models. The check uses the recorded method membership and normalized financial facts. It tests arithmetic, not model suitability. Of 250 displays, 210 use Atlas and 40 show analyst ranges. Of those 40, 37 lacked support for a model and CHTR, CRWD and HON failed the publication bound. See atlas-check.json.
- 238 comparable diluted trailing EPS figures agreed with reconstructed statements within a cent. All 23 material feed differences, including eight in the original group, matched the selected statement basis at rounded cents. Twelve lacked paired comparable checks. Seven statement differences remain across AIG, AZN, BAC, BSX and PGR. Two providers can use different reporting definitions. See eps-audit.json and audit.json.
- 364,043 price bars, 53 split transitions, 1,500 Fibonacci values, rolling extremes, moving averages and RSI were checked, including expected missing results. The independent Pace replay shares the same frozen classifier. It matched 250 outputs, with 248 usable zones and insufficient history on CBRS and FPS. The single Nov 30–Dec 24 observed interval had 128 positive price moves among 248 stocks. This cannot establish a Buy hit rate. See pace-check.json and pace-outcomes.json.
- The offline replay scripts require the original private exports. They are included for inspection. No keys or account access are needed to read the results.

## Product verification

- Production web build, data audit, lint, formatting, TypeScript, 3,291 tests and local API checks passed. Next.js warned about ESLint plugin detection. Standalone strict lint passed. No payment, live account write or deployment was performed.
- Chromium checked 40 paths at 320, 402, 820 and 1440 pixels, including expected 404 behavior. A separate local fixture build exercised navigation, keyboard focus, sorting, research tabs and dialogs. Overview and Valuation rendered 500 times with the 250 recorded stocks. Screenshots are examples using demo fixtures. The six table images use illustrative rows and a stubbed logo loader. Remote logo availability remains provider-dependent.
- Compare, Portfolio and Research passed nine short/long footer checks. The footer rests at the bottom of short pages and follows long content. The mobile navigation stays fixed with separate clearance. Portfolio history handles empty ledgers. Investors and market options use more compact controls, better number alignment and clearer sorting scope. PWA update from R85, reload and offline fallback passed in local Chromium.
- A local 53-record benchmark of valuation, decision, display and monthly thresholds measured a median of 120.43 ms in R85 and 77.20 ms in R86.1. The 90th percentile went from 244.96 ms to 282.70 ms. The R86 field contains the final build in this package. Pace histories and thresholds matched. Local runtimes vary with background load. This excludes network, rendering and device load time. See performance.json.
- iOS uses the matching 87 shared modules. All 250 calculation comparisons and all 250 bundled JavaScript entrypoint comparisons passed under Node. Swift syntax parsing, scheme, project and asset checks passed. Native safe-area spacing, tables and controls were updated. No Xcode compilation, physical device, Apple signing, live notification, live model response or App Store test took place. See START-R86.md in the iOS ZIP.

These data do not support a 9.5/10 reliability or forecast claim. Future accuracy requires archived point-in-time predictions, outcome dates, an unchanged benchmark and a test period outside model development.
