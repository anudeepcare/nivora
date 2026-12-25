# AURYN R85 · Private review
24 December 2026 · Web and PWA 1.1.0-rc.2 · iOS 0.22.0 build 48

Start with **AURYN-R85-250-Stocks.html** in the outer ZIP. It runs offline. Search for any ticker or filter for the original 20 valuation gaps, the 23 paired EPS differences, unconfirmed zones and analyst-only ranges. Open a row for its inputs and timing. The percentages compare each price with the same settled close. They are not probabilities.

The web ZIP opens directly at the project root. See README.md, verification/r85 and the eight images under verification/r85/screens. The iOS ZIP includes Auryn.xcodeproj, the calculation bundle and START-R85.md. Extract the two projects separately. The changes file compares their contents with the private R84 bundles. Each archive has a SHA-256 manifest. Source only. No credentials, raw private provider exports, dependency folders or signed binaries are required in the delivery. No publication, Git push, account changes or deployment.

## Decision and data checks

| Check | Observed result |
|---|---|
| EODHD daily bars | 364,043 rows across 250 issuers. 53 split transitions checked. No duplicate days or invalid OHLC. |
| EODHD versus SentiSense close | 250/250 within $0.005 for Dec 24. BK had stopped in May. The expanded set uses the active BNY listing, without stitching the old prices. |
| Technical indicators | Independent SMA50, SMA200, RSI14, 126-session range and 50/200-week WMA checks agreed, including nulls where history is incomplete. All 1,500 Fibonacci levels agreed. |
| Pace | 250/250 comparison records matched across eight fields, including two missing levels. The Python implementation rebuilds the 42 inputs from daily records and traverses the same 250 frozen trees. |
| EPS | 238 same-period USD pairs. 215 within the initial tolerance. 23 differences supported by quarterly data. All 238 SentiSense reconstructions within $0.01, 236 at the same rounded cent. |
| Atlas | 322 method triples independently recalculated for 213 issuers. 184 earnings, 122 cash-flow and 16 sales calculations. Maximum absolute numerical difference below $0.000001. |
| Display | 210 Atlas ranges and 40 distinctly labelled analyst ranges. Overview and Valuation agreed in 500/500 populated component renders. |
| iOS calculation bundle | 250/250 matched web Atlas, display, technicals, Pace, entry and holder decisions. The bundled entry point also returned 250 matching displays. |
| Apps | 3,273 web tests passed. 38 focused decision and R85 tests repeated after final copy edits. Data audit, lint, formatting, typecheck, production build with 80 static pages and API regression suite passed. |
| UX | 160/160 checks across 40 paths at 320, 402, 820 and 1440 px, including the expected 404. All nine Research tabs and both purchase dialogs passed the Chromium mobile test. |

## What changed in Atlas

R85 pairs post-report multiples with the earnings actually reported at that time. It gives newer observations greater weight, halving the weight every two reports. It partially normalizes large shifts in earnings relative to the recent median. The amount of adjustment increases from zero to 50% as the larger ratio crosses 1.25× to 2×. The model uses a weighted geometric center and log dispersion, then applies the low, central and high annual EPS forecasts and discounts each result to the reference date. Missing EPS endpoints use a disclosed 20% stress. When forecast EPS exceeds 1.5 times the latest trailing figure, the downside EPS input cannot exceed that trailing figure. The discount assumptions are 13%, 10% and 9%. These are research choices, not observed probabilities.

EODHD supplies the historical closes, earnings history, annual estimates, statement and share inputs. Eligible cash-flow projections use per-share cash generation and dilution. Where the cash and earnings centers disagree by more than 2.5×, earnings lead and cash flow remains a stress test. A qualified sales scenario can cover some companies without dependable positive earnings. It requires comparable post-filing history, a credible share count and a supported revenue range. It is excluded from the favorable valuation gate. SentiSense supplies a separate trailing GAAP diluted EPS check and a single analyst target cohort. The analyst mean is never substituted into an Atlas base case.

**MU** at $760.19 illustrates the difference. R85 produced $475.09 / $1,178.70 / $1,889.67. Those numbers remain highly sensitive to the earnings path. P1 Watch identifies the unmet 200-day trend check. A high upside estimate alone cannot authorize an entry.

Of the 20 prior headline gaps, **CRDO, NVDA, HIMS, MP, SNOW and RBLX** now show Atlas scenarios. The original group moved from 33 to 39 Atlas displays out of 53. The other 14 use labelled analyst targets. Across all 250, 37 lacked a supported model and CRWD, HON and HPQ exceeded the headline range policy. Their internal cases were kept out of the main display. PGY and TDOC lacked a SentiSense analyst response. Both had a separate Atlas range.

All eight original material EPS differences were supported by rebuilt statement data. They were CBRS, CIFR, CRWV, CVNA, IREN, NBIS, SE and USAR. The initial comparison uses the larger of $0.10 and 5% of absolute SentiSense EPS, with sign changes treated separately. Six non-USD filings, four unconfirmed reporting currencies and two single-source cases are outside the paired count. Comparing a provider's quarterly and annual facts with its own TTM number cannot independently authenticate the underlying filings. Seven comparable raw statement fields exceeded the larger of $1,000 or 1% across AIG, AZN, BAC, BSX and PGR. See audit.json for those unresolved differences. The two providers' analyst means agreed within one cent on 216 of 248 pairs and within 5% on 248. Their constituents and observation times may differ.

## How to interpret performance

The current month is provisional. 26 provisional levels await deeper-zone confirmation. CBRS and FPS lack 12 completed months. Older gaps affect AZN, BIIB, BMNR and NBIS. AZN and BIIB have missing historical week-end closes, so the 200-week WMA is withheld. The checker uses market week ends inferred from the peer sessions. It rejects an earlier weekday as a substitute. One zero-volume CBRS row precedes its IPO date and can affect an all-history chart start. The replay retains the provider's row. The settled audit produced 36 Buy, 113 Watch, 33 Wait, 62 Review and 6 Avoid entry labels. Four buys were supported by Pace alone with valuation unconfirmed. No signal quota was imposed.

**Historical diagnostic.** Using 197 added stocks as a separate cohort, the revised multiple rule reduced median absolute error from 18.31% to 13.42% over one report and from 25.36% to 22.83% over four. Carrying the last price forward did better at 10.66% and 21.35%. Those samples covered 606 observations from 160 stocks and 570 from 147. The test carries trailing earnings forward, only uses earlier positive multiple observations and checks 2026 post-report prices. These overlapping windows use currently available histories with potential revisions and survivor bias. This tests one component. It does not backtest the full forward model, a trading strategy or the accuracy of future returns. The results do not establish a 95% success rate.

## Experience and remaining limits

The mobile portfolio uses readable holding groups and separate actions. The company header owns a single closing range. Primary navigation, subtabs and controls use consistent brand fills. Method notes are behind information controls. AURYN Investors replaces Super Investors on active surfaces. Larger record tables gained filtering, typed sorting and visual comparisons. Fixed summaries and small comparison groups retain their natural order. Pagination can limit filtering to visible rows. The owner and Pro screens, plan gates, labels, release notes, terms, privacy and methodology were updated. Legal text still needs operator review. Access checks used isolated accounts and simulated transports. No live charge, notification delivery, App Store submission or production sign-in was tested.

248 company image files decoded in local Chromium. MSFT uses a built-in web vector. The native set also covers 249 of 250. PATH had no verified image from either provider and uses a ticker mark. The checks establish file coverage, not an independent trademark verification. Other symbols depend on the authenticated logo service.

Median computation on the original 53 records went from 249 to 127 ms, about 49% lower. P90 went from 603 to 239 ms. The benchmark compares the Atlas, display, decision and threshold path with identical input, alternating order and three warmups. This measures local computation. Three home navigation load events took 1,100, 851 and 677 ms on loopback. No real-network or physical-device speedup has been inferred.

The responsive tests used local illustrative previews in an isolated build. Production traces excluded development data. The separate provider test rendered populated components from the private exports. Chromium verified the R84 to R85 worker upgrade, reload and offline fallback, with only the icon and offline page in the checked cache. No private data was cached by that worker test. Authenticated routes were not all traversed with a live paid account. The build emitted a nonfatal Next.js ESLint plugin detection warning. Standalone lint passed.

**Review scores** are judgment calls based on the evidence here. Web and PWA UX 9.0/10, tested functionality 9.0/10, decision clarity 8.5/10 and valuation methodology 8.0/10. Outstanding issues include signal interpretation, the historical baseline result, incomplete coverage and real device testing. Native UX remains unscored. Both schemes, project references, 31 Swift files and 269 PNGs passed structural checks. The shared calculator ran in Node. Xcode compilation, native runtime, signing, biometrics, push, VoiceOver and physical scrolling remain unverified.

## Reproduction notes

See the web README for local build commands. The private audit scripts expect separately authorized provider records beside the web project under eod250 and senti250. Generate the private replay from the web root with AURYN_AUDIT_DIR=../audit85 and node --experimental-transform-types verification/r85/replay-private.mjs. Run eps-audit.py and pace-check.py from the web root. Run atlas-check.py and check-private.py from the parent, with the prior 53-stock report in audit84 for the historical diagnostic. The audit folder contains derived results and no raw response bundle. The 250 rows in the outer HTML file are available without connecting to a service.
