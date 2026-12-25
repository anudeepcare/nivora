# AURYN R86 · Private verification

24 December 2026 close · Web and PWA 1.1.0-rc.2 · iOS 0.22.0 (49)

Open AURYN-R86-250-Stocks.html in the combined download. Search by ticker and expand a row for inputs, price basis, decision and comparison. “Behind price” lists tickers whose median historical error exceeded the unchanged-price benchmark. The HTML file works offline. The accompanying JSON, scripts and screenshots are under verification/r86 in the web project. The ZIP omits older verification JPEGs, dependencies, private provider exports and secrets.

## What changed

Atlas now keeps positive trailing earnings observations outside the old 3–100× band. Extreme multiples once caused the model to skip recent quarters and rely on older earnings. Current extreme or sparse observations trigger a sensitivity flag. Stale trailing data cannot silently stand in for a missing current period. A report dated up to seven days before a standardized quarter end requires a later matching statement filing and uses the first close after that filing. This corrected the COST alignment and added three matched windows at each horizon in this diagnostic.

The earnings model normalizes historical EPS toward the latest trailing year, limits isolated log multiples with a median-based dispersion measure and gives older observations half the weight every 1.5 reports. It blends the latest adjusted post-report P/E with the robust historical center. The blend coefficient moves linearly from 100% at three months to 75% at a year and stays within those bounds unless an outlier warrants less. The center itself includes the latest observation. Sales keeps its historical center. The model uses dated annual estimates and discounts scenarios at 13%, 10% and 9%. Bounds can include explicit stresses. Cash-flow estimates use a separate path. These are conditional model outputs. Analyst targets remain separate.

Pace uses the eligible zone, business checks, trend and valuation to explain entry and holder actions. A confirmed accumulation zone can support an entry independently of an Atlas discount. Five of 35 Buy readings were explicitly labeled “Pace only · Valuation unconfirmed” (BAC, GOOGL, MS, TMUS and UBER). No expensive reading triggered Buy. The policy was not loosened to increase Buy counts. See decision-check.json for all 250 decisions.

## Matched historical comparison

Median absolute percentage error in the post-report price test. Lower is better.

| Horizon | Tickers | Windows | R85 rule | R86 | Last price | R86 wins / ties / losses vs price |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| One report | 191 | 719 | 14.196% | 11.068% | 10.935% | 25 / 657 / 37 |
| Four reports | 176 | 676 | 22.833% | 21.847% | 22.108% | 323 / 0 / 353 |

Among windows where R85 lost to the unchanged-price benchmark, R86 cut error in 452 of 459 one-report windows and 374 of 387 four-report windows. This selects past misses and cannot establish overall accuracy. Across all matched windows, mean errors were 14.99% vs 14.33% and 28.83% vs 28.68%, respectively, in favor of unchanged price. In the original cohort the four-report median rose from 24.014% to 25.026% across 97 windows, versus 25.504% for unchanged price. In the expansion cohort the four-report median fell from 22.811% to 21.455%, versus 21.292% for unchanged price. The pooled median advantage is small.

The fixed grid in selection.json uses endpoints before 2026. The diagnostic uses 2026 endpoints, including outcomes reviewed during development. It replays the R85 formula on common starting windows and compares post-report prices holding starting EPS constant. It isolates the P/E fit. It excludes forecast EPS changes, discounting, DCF, sales, intra-year interpolation and trading actions. Short-horizon ties occur by design. Positive earnings requirements, revised vendor history, current universe selection and overlapping windows limit inference. This is retrospective development evidence. An untouched prospective test of stored full forecasts, future returns and downside coverage remains outstanding. See audit.json and paired-errors.json.

## Provider and numerical checks

- Replayed 250 stored EODHD and SentiSense records for the same close. All 250 closing prices agreed within half a cent. No new paid feeds were used. The audit does not test current upstream uptime.
- Python recalculated 323 sets of three scenarios on 213 modeled stocks within $0.000001. These include 188 earnings, 122 cash-flow and 13 sales models. The check uses the recorded method membership and normalized financial facts. It tests arithmetic, not model suitability. Of 250 displays, 210 use Atlas and 40 show analyst ranges. Of those 40, 37 lacked support for a model and CRWD, HON and HPQ failed the publication bound. See atlas-check.json.
- 238 comparable diluted trailing EPS figures agreed with reconstructed statements within a cent. All 23 material feed differences, including eight in the original group, matched the selected statement basis at rounded cents. Twelve lacked paired comparable checks. Seven statement differences remain across AIG, AZN, BAC, BSX and PGR. Two providers can use different reporting definitions. See eps-audit.json and audit.json.
- 364,043 price bars, 53 split transitions, 1,500 Fibonacci values, rolling extremes, moving averages and RSI were checked, including expected missing results. The independent Pace replay shares the same frozen classifier. It matched 250 outputs, with 248 usable zones and insufficient history on CBRS and FPS. The single Nov 30–Dec 24 observed interval had 128 positive price moves among 248 stocks. This cannot establish a Buy hit rate. See pace-check.json and pace-outcomes.json.
- The offline replay scripts require the original private exports. They are included for inspection. No keys or account access are needed to read the results.

## Product verification

- Production web build, data audit, lint, formatting, TypeScript, 3,281 tests and local API checks passed. Next.js warned about ESLint plugin detection. Standalone strict lint passed. No payment, live account write or deployment was performed.
- Chromium checked 40 paths at 320, 402, 820 and 1440 pixels, including expected 404 behavior. A separate local fixture build exercised navigation, keyboard focus, sorting, research tabs and dialogs. Overview and Valuation rendered 500 times with the 250 recorded stocks. Screenshots are examples using demo fixtures. The six table images use illustrative rows and a stubbed logo loader. Remote logo availability remains provider-dependent.
- Compare, Portfolio and Research passed nine short/long footer checks. The footer rests at the bottom of short pages and follows long content. The mobile navigation stays fixed with separate clearance. Portfolio history handles empty ledgers. Investors and market options use more compact controls, better number alignment and clearer sorting scope. PWA update from R85, reload and offline fallback passed in local Chromium.
- A local 53-record benchmark of valuation, decision, display and monthly thresholds improved median computation from 89.88 ms to 63.86 ms (28.95%). Pace histories and thresholds matched. This excludes network, rendering and device load time. See performance.json.
- iOS uses the matching 87 shared modules. All 250 calculation comparisons and all 250 bundled JavaScript entrypoint comparisons passed under Node. Swift syntax parsing, scheme, project and asset checks passed. Native safe-area spacing, tables and controls were updated. No Xcode compilation, physical device, Apple signing, live notification, live model response or App Store test took place. See START-R86.md in the iOS ZIP.

Engineering review scores are subjective. Web/PWA presentation 9.1/10, tested functionality 9.0/10, decision clarity 8.8/10, Atlas methodology 8.5/10. Native UX and future prediction accuracy remain unscored. A 9.5 or 10 reliability guarantee would exceed the evidence.
