# AURYN R84 — private release candidate

December 24, 2026 | Web/PWA 1.1.0-rc.2 | Native SwiftUI source 0.22.0 build 47 (not signed or distributed)

## Provider and model changes
- Only approved EODHD and SentiSense source records were used for this audit. Replayed all 53 stocks from the same completed-session snapshot: 159/159 EODHD reads and 211/212 SentiSense reads (PGY analyst consensus unavailable). No credentials, raw vendor payloads, authenticated account records or provider purchases are included.
- R84 adds financial-sector earnings-based present-value cases when appropriate dated GAAP earnings, historical same-basis multiples and share/currency alignment are available. It does not force a general-purpose industrial free-cash-flow model onto regulated financials. The new output is marked high sensitivity and does not act as independent entry confirmation. BAC, JPM, UNH, HOOD, MELI, PGY and SOFI gain cases. The preceding R83 corrections remain: nearest eligible fiscal EPS, explicit discount horizon, comparable-regime multiples, publication gates, completed-month Pace eligibility and business/funding checks.
- 53/53 stocks have a displayed range: 33 Atlas (including high-sensitivity cases) and 20 explicitly labeled analyst ranges. 36 independent model results were computed; three do not pass publication conditions. Where no suitable independent estimate exists, analyst low/mean/high are not presented as Atlas bear/base/bull. No fabricated cases or manufactured buy signals.
- Native now uses the same model and display functions as the web, including source status and assumptions; 87 shared modules synchronized. Fixed JavaScriptCore portability in URL validation and the asynchronous browser scheduler adapter in native Pace range calculation. A synchronous background actor adapter does not change the numerical algorithm.
- The PWA's cache identity is advanced to R84. Navigation active and hover visual hierarchy, primary and secondary controls, focus, numerical table alignments and mobile touch targets are refined. Prior R81–83 responsive layout and duplicate removal fixes are preserved. Native tabs align with web destination order and labels, use a consistent restrained gradient without underlines, and open Overview by default for eligible automatic-report users; existing user preferences and access gates are preserved. Native decision cards distinguish Atlas, conditional estimates and analyst ranges. Existing native source is preserved rather than replacing it with a WebView.

## Measured data/calculation verification
| Check | Result |
|---|---:|
| Independent price comparison | 53/53 within half a cent |
| 50/200-day SMA, RSI14, range, 50/200-week WMA, Pace eligible stage | 53/53 per field including appropriate missing values |
| Fibonacci | 318/318 |
| Computed Atlas case ordering and upside | 36/36 |
| Same-period financial statement metric comparisons | 208/209 within tolerance |
| Trailing EPS cross-provider agreement | 42/50 within max($0.10, 5%) — 8 discrepant |
| Analyst consensus mean cross-provider | 52/52 within 5%; 45/52 within one cent |
| Model/analyst range presentation | 53/53 |
| Web and native JS module parity (Atlas, presentation, Pace, technicals, new/owner action) | 53/53 |
| Populated Overview and Valuation component renders | 106/106 |
| Web unit/integration tests | 3,251/3,251 |

The eight EPS discrepancies are CBRS, CIFR, CRWV, CVNA, IREN, NBIS, SE and USAR. BAC has the single material statement-field difference (revenue). Do not average incompatible GAAP, adjusted or share-basis EPS. Quote checks cover settled prices, not transport latency or streaming reconnect. SentiSense analyst mean is distinct from model base. The data audit reflects the observation date and does not establish independent future fair value truth. The earlier regime study had 83 observations across 18 stocks: median absolute log-price error 0.2583 to 0.2011 (22.1% lower). It uses retrospectively available reported EPS, not archived forecast vintages and is not a forward return backtest. Prior held-out Pace reference-label agreement was 205/223 (91.9%); not investment accuracy.

Pace new-entry actions: 7 Buy, 9 Wait, 17 Watch, 17 Review and 3 Avoid. This is not a request to buy or sell. No decision was relaxed merely to increase the Buy count. The current forming technical zone, confirmed eligibility, business review, valuation sensitivity and entry action are separate concepts.

## UI and release checks
- `npm run verify`: passed, including data audit, ESLint, formatting, 3,251 tests, typecheck and production build (80 static pages). Next.js emitted a nonfatal ESLint plugin warning.
- Local demo route checks: 160/160 across 40 paths at 320, 402, 820 and 1440 CSS pixels, including the expected 404; no measured document overflow or duplicated stock summary.
- Local mobile interaction suite: passed holding sorting, both purchase dialogs, responsive controls, nine research tabs, horizontally scrollable rail and keyboard focus restoration. One 52-week range remains when quote details are expanded.
- Native actual JSON model entrypoint: 53/53 matching display basis and scenario values, zero reported calculation problems.
- The previous R83 offline-cache upgrade and fallback test remains baseline evidence; the cache version advanced again in R84. The R84 installed iOS PWA was not tested.
- Selected populated illustrative screens visually inspected and retained in `verification/r84/visual-checks`: 402px Overview, portfolio, holdings, Research and Today; 1440px Overview. These are local demo screenshots, not real vendor prices or actual iOS installations.
- Initial design assessment: desktop 8.8/10 and mobile PWA 8.8/10 (subjective, local browser only); tested calculation agreement 10/10 on the specified formulas; source reconciliation limited by trailing EPS 8.4/10. Native UI rating and future valuation/Pace predictive accuracy are not established.

## Outstanding limitations/release requirements
- Actual iPhone/iPad native Swift compilation, signing, simulator and touch/VoiceOver tests cannot be performed in this Linux workspace. CheckModels.cjs and shared calculation parity tests pass, but cannot establish full native UI functionality. Open both schemes in Xcode on a Mac and verify physical iPhone/iPad and multitasking views before distribution. No App Store submission or GitHub/staging/production change occurred.
- R83 is the prior visual baseline. No new real authenticated user-account mutation or live production testing occurred. A browser emulation is not an installed iOS PWA, so standalone Safari and actual iOS safe areas remain a device verification gate. Logo availability still depends on legitimate provider coverage; a branded ticker fallback is intentionally retained.
- A 95%+ prediction accuracy, 9.5+ overall quality score, or design award cannot honestly be certified. 100% observed calculation agreement is a bounded sample result, not the accuracy of fair-value predictions. Independent model coverage is 33/53 (62.3%) and displayed range coverage is 53/53 (100%). Remaining coverage and EPS discrepancies are explicit release risks. No new provider subscriptions are required to perform these checks.

## Source handoff
The Web and iOS source ZIPs are separately extractable; each has an internal SHA-256 manifest. Web `verification/r84/stocks.csv` and `audit.json` contain the per-ticker derived results, and `populated-render.json` contains the rendering checks. Earlier verification is retained in the source baseline, separately labeled by release. No raw vendor data or credentials. The replay scripts need privately held source input files, which are explicitly excluded. Existing deployment scripts are retained, but must not be run without your separate authorization. No deployment has been made.
