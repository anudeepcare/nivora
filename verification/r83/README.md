# AURYN R83 — Private connected-provider verification
**Observation: December 24, 2026, completed US equity session.** This is a software and market-data audit, not a recommendation or a forecast outcome study. No deployment, GitHub push, subscription change, credential exposure, or production write.

## What changed

1. Atlas earnings scenario calculation now applies the nearest eligible fiscal EPS ending 90–1,461 days ahead, rather than silently skipping the next fiscal year at 179 days. The discount uses the actual remaining time.
2. When earnings have moved materially and historical observations cover a comparable current regime, Atlas uses EPS-similarity weighted P/E percentiles. The same weights are used across the three cases to retain scenario ordering. Current share price and analyst price targets are not inputs to that model. When the forecast lies beyond 2.5× or below 0.4× the latest comparable trailing EPS, or the effective sample is concentrated, mark high sensitivity. No case is capped or replaced with an analyst target.
3. Pace now explains the month-end confirmation gate when a deeper forming reading exceeds confirmed eligibility. The technical classifier and existing business/funding gates remain unchanged. A technical level is not a buy order. A validated expensive Atlas value blocks otherwise eligible accumulation; high-sensitivity valuation does not establish attractiveness. The previously documented independent-value-only fallback is retained.
4. Public methodology revised, release identity and PWA offline cache version advanced, and old AURYN offline-shell caches retired. No data-response caching was added.

## Evidence

**EODHD** 159/159 read requests (53 fundamentals, 53 price histories from January 2021, 53 split datasets).
**SentiSense** 211/212 requests (53 quarterly, 53 annual, 53 snapshots, 52 analyst consensus; PGY unavailable).
**Replayed** 53/53 through actual normalization, scenario, technical and decision modules on the latest completed close. The replay uses a constructed settled-close quote, not the streaming quote transport; original provider payloads and secrets are excluded from this archive.

| Check | Result |
|---|---:|
| EODHD/SentiSense completed close | 53/53 within half a cent |
| 50/200-day SMA, RSI14, 126-session high/low | 53/53 applicable calculations or nulls in each field |
| 50/200-week WMA | 53/53 computations or nulls; 48 actual 200-week values |
| Fibonacci | 318/318 arithmetic checks |
| Current and confirmed Pace eligibility | 53/53, including 2 unavailable levels |
| Displayed SentiSense analyst mean | 52/52 |
| EODHD vs SentiSense analyst means | 52/52 within 5%; 45/52 within a cent |
| Five same-period financial statement metrics | 208/209 within 1% (or absolute $1,000 for very small values) |
| Trailing EPS comparison | 42/50 within max($0.10, 5%); 8 material differences |
| Computed Atlas cases | 29/29 finite, ordered, and base upside reconciles |
| Automatic display | 26 Atlas, 26 analyst range, 1 unavailable |

The statement comparison uses the latest matching USD fiscal quarter when the SentiSense period-end date is supplied. Net income, operating cash flow, total assets each matched 43/43; operating income 37/37; revenue 42/43. BAC revenue differed; a banking gross/net revenue definition may explain the difference, but it is not verified. The EPS discrepancies concern CBRS, CIFR, CRWV, CVNA, IREN, NBIS, SE and USAR. A headline trailing field is not necessarily the same accounting share basis as SentiSense GAAP diluted. No cross-provider EPS averaging was performed. Analyst mean gaps over one cent: BABA, CEG, JPM, PANW, PLTR, UBER, UNH. Three half-cent EODHD quotes differ only at display rounding. A missing 200-week average is not an error where history is insufficient.

## Historical multiple-mapping check

83 expanding-window observations across 18 stocks where the revised weighting condition activates. Actual subsequently reported trailing EPS is given to both methods; neither uses the target-period price during estimation. Median absolute log price error 0.2583 → 0.2011 (22.1% lower), mean 0.3713 → 0.2546 (31.4% lower). This is a retrospective method comparison on the selected universe and activation subset, with today's reported historical dataset (possible revisions). It is **not** a dated forecast-vintage backtest, a representative sample of all equities, or evidence of live trading returns. The Pace classifier's earlier held-out reference-label result 205/223 (91.9%) is not future directional accuracy. No 9.5/10 or 101/10 predictive claim is justified.

## All 53 stock cases and decisions

Raw computed cases may appear here even if the application correctly falls back to analyst range. The analyst mean is not the model base. High sensitivity is not an entry valuation. P = forming/current technical stage; eligible = confirmed-capped stage. Closing-session reference, USD per share throughout.

| Ticker | Close | R82 base | R83 bear | Base | Bull | Analyst mean | Current / eligible | Signal | Display |
|---|---:|---:|---:|---:|---:|---:|---|---|---|
| AAPL | 345.67 | 273.06 | 152.11 | 273.06 | 378.98 | 350.33 | P1 / P1 | Watch | atlas |
| AMD | 481.10 | 781.50 | 512.18 | 781.50 | 1,401.19 | 643.33 | P1 / P1 | Watch | atlas |
| AMZN | 274.21 | 334.91 | 236.03 | 307.84 | 388.40 | 327.20 | P1 / P1 | Review | atlas |
| APP | 505.65 | 845.17 | 360.37 | 650.36 | 878.46 | 491.28 | P1 / P1 | Buy | atlas |
| ASTS | 27.83 | — | — | — | — | 53.32 | P4 / P4 | Review | analyst-band |
| AVGO | 398.38 | 833.89 | 651.91 | 833.89 | 1,051.37 | 502.07 | P1 / P1 | Buy | atlas |
| BABA | 85.29 | — | — | — | — | 154.46 | P4 / P4 | Review | analyst-band |
| BAC | 47.45 | — | — | — | — | 61.20 | P4 / P2 | Buy | analyst-band |
| CBRS | 131.31 | — | — | — | — | 197.29 | — / — | Review | analyst-band |
| CEG | 280.65 | 393.54 | 235.75 | 357.01 | 476.40 | 346.43 | P1 / P1 | Watch | atlas |
| CIFR | 6.89 | — | — | — | — | 21.82 | P4 / P4 | Avoid | analyst-band |
| COIN | 101.72 | — | — | — | — | 172.36 | P4 / P4 | Review | analyst-band |
| COST | 1,051.81 | 1,068.86 | 827.05 | 1,068.86 | 1,173.00 | 1,119.47 | P1 / P1 | Watch | atlas |
| CRDO | 94.15 | 356.95 | 202.83 | 250.88 | 318.08 | 197.01 | P4 / P2 | Wait | analyst-band |
| CRWD | 259.64 | 47.89 | 15.75 | 47.89 | 75.90 | 257.89 | P1 / P1 | Review | analyst-band |
| CRWV | 57.05 | — | — | — | — | 105.68 | P3 / P3 | Review | analyst-band |
| CVNA | 80.65 | — | — | — | — | 82.45 | P1 / P1 | Watch | analyst-band |
| DIS | 136.27 | 111.94 | 77.32 | 111.94 | 161.30 | 139.90 | P1 / P1 | Watch | atlas |
| FPS | 23.70 | — | — | — | — | 38.00 | — / — | Review | analyst-band |
| GOOGL | 292.91 | 326.73 | 181.10 | 335.33 | 491.68 | 391.76 | P2 / P2 | Buy | atlas |
| HIMS | 13.26 | — | — | — | — | 22.50 | P4 / P4 | Review | analyst-band |
| HOOD | 76.64 | — | — | — | — | 115.91 | P3 / P3 | Wait | analyst-band |
| IREN | 13.74 | — | — | — | — | 48.15 | P4 / P4 | Review | analyst-band |
| JPM | 311.50 | — | — | — | — | 369.00 | P1 / P1 | Watch | analyst-band |
| KTOS | 33.60 | 52.44 | 30.87 | 54.59 | 90.45 | 70.88 | P4 / P4 | Review | atlas |
| MELI | 1,529.80 | — | — | — | — | 2,129.68 | P3 / P3 | Wait | analyst-band |
| META | 736.89 | 776.07 | 562.24 | 776.07 | 1,037.40 | 840.88 | P1 / P1 | Watch | atlas |
| MP | 41.56 | — | — | — | — | 62.94 | P2 / P2 | Review | analyst-band |
| MSFT | 466.63 | 634.91 | 463.06 | 531.98 | 700.16 | 635.32 | P1 / P1 | Watch | atlas |
| MU | 760.19 | 3,363.47 | 1,094.51 | 1,236.30 | 3,344.56 | 1,287.37 | P1 / P1 | Watch | atlas |
| NBIS | 95.17 | — | — | — | — | 218.27 | P4 / P4 | Review | analyst-band |
| NFLX | 65.59 | 65.59 | 23.38 | 65.59 | 104.04 | 83.24 | P3 / P3 | Wait | atlas |
| NOW | 80.26 | 110.84 | 39.48 | 110.84 | 175.80 | 147.17 | P4 / P4 | Wait | atlas |
| NVDA | 141.83 | 578.92 | 192.99 | 486.76 | 660.85 | 233.39 | P4 / P3 | Wait | analyst-band |
| OKLO | 20.72 | — | — | — | — | 46.78 | P4 / P4 | Avoid | analyst-band |
| ORCL | 120.04 | 222.52 | 157.70 | 184.76 | 227.63 | 204.25 | P3 / P3 | Review | atlas |
| PANW | 500.95 | 133.79 | 47.40 | 133.79 | 212.11 | 432.42 | P1 / P1 | Watch | atlas |
| PGY | 14.89 | — | — | — | — | — | P2 / P2 | Wait | unavailable |
| PLTR | 208.16 | 198.76 | 151.75 | 198.76 | 256.67 | 226.54 | P1 / P1 | Watch | atlas |
| RBLX | 77.61 | — | — | — | — | 58.29 | P1 / P1 | Review | analyst-band |
| SAP | 205.03 | — | — | — | — | 283.75 | P1 / P1 | Watch | analyst-band |
| SE | 76.81 | 219.42 | 96.88 | 180.92 | 270.92 | 128.48 | P3 / P3 | Wait | atlas |
| SHOP | 179.99 | 174.78 | 117.36 | 174.78 | 232.28 | 177.72 | P1 / P1 | Watch | atlas |
| SNOW | 298.45 | — | — | — | — | 430.04 | P1 / P1 | Review | analyst-band |
| SOFI | 13.36 | — | — | — | — | 20.38 | P4 / P4 | Review | analyst-band |
| TSLA | 393.52 | 119.56 | 54.03 | 119.56 | 248.69 | 407.37 | P1 / P1 | Watch | atlas |
| UBER | 61.67 | 107.79 | 42.71 | 107.79 | 202.39 | 94.94 | P4 / P3 | Buy | atlas |
| UNH | 350.35 | — | — | — | — | 481.67 | P1 / P1 | Watch | analyst-band |
| USAR | 6.09 | — | — | — | — | 20.34 | P4 / P4 | Avoid | analyst-band |
| VRT | 185.55 | 290.31 | 194.57 | 312.14 | 445.68 | 306.89 | P2 / P2 | Wait | atlas |
| VST | 148.74 | 185.91 | 73.18 | 134.99 | 236.29 | 198.92 | P1 / P1 | Buy | atlas |
| XOM | 160.16 | 247.69 | 92.98 | 247.69 | 406.24 | 183.57 | P1 / P1 | Buy | atlas |
| ZETA | 37.25 | 34.45 | 20.69 | 34.45 | 55.16 | 43.29 | P1 / P1 | Watch | atlas |

**Outstanding:** PGY did not return an eligible full analyst range or independent cases; missing evidence is not fabricated. The remaining 24 stocks without a qualified Atlas model require better comparable business evidence and sector-specific model inputs (e.g., complete contracted capacity, capex, debt/funding and dilution for infrastructure). These were not deduced from competitor screenshots. Analyst targets are published opinions, not independently verified future values.

See `audit.json`, `stocks.csv`, actual regression tests, and the earlier R82 screen/route/PWA review. The research model sources are `lib/atlas-value-v2.ts`, `lib/auryn-decision.ts`, `lib/current-pace.ts`, `lib/eodhd-normalize.ts`, and `lib/technical-context.ts`. The R83 verification notes are below.

## Local software verification

- `npm run verify` exited 0: data audit, standalone ESLint, Prettier, all 3,250 tests, typecheck, and production build passed. The Next.js plugin warning remains; the build generated 80 static pages. The tests include revised regime weighting, fiscal selection, sensitivity guards and decision blocker regressions.
- `populated-render.json`: 106/106 isolated React server renders of Overview and Valuation with actual normalized records for the 53 tickers. This is not end-to-end live transport or all-stock browser testing.
- PWA Chromium on loopback: R82 service worker active, R83 upgrade prompted, 44px confirmation button, accepted reload returned R83, only offline shell and icon cached, offline fallback, zero browser exceptions. Actual installed iPhone Safari/WebKit and native iOS remain untested.
- UX is not redesigned again in this release: R82 visual review rated desktop 8.8/10 and mobile 8.7/10. Real user authentication, billing, brokerage sync, streaming quotes, and notification delivery on physical devices were not exercised as part of this iteration. Ratings are subjective, not a 9.5 or 10/10 certification.

The decision replay yields Buy 7, Wait 9, Watch 17, Review 17, Avoid 3. A P1 Buy can use the existing qualified independent-valuation path; for example APP and AVGO. A Buy based on technical confirmation does not promise that the independent model is reliable or the stock will outperform. Use the recorded blockers and provenance rather than the count of positive signals as a correctness measure.
- Local production browser smoke: 72/72 public/expected-error checks passed and 88/88 fixture-route requests were blocked with HTTP 404 as required. `production-protected-routes.json` retains the original fixture-harness verdict and the corrected production expectation. No fixture is shipped as an authenticated page.
- The live replay used EODHD-normalized earnings estimates, historical prices and company statements for independent Atlas computations, and SentiSense for cross-provider financial comparison and independent analyst consensus. The historical price data and full provider payloads remain outside the final package.
- Development-only populated fixtures: 160/160 route/viewport checks passed (40 paths × 4 viewport widths: 320, 402, 820, 1440). This verifies route responses, nonempty content, document overflow, at-most-one stock summary and browser exceptions. It does not prove all interactions or real account services; local `/api/auth/recovery` correctly stayed unavailable without configured authentication. No public preview or hosted deployment was used.
