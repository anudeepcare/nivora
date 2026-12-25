# AURYN R86.2 · Private verification

December 24, 2026 US close · Web and PWA 1.1.0-rc.2 · iOS 0.22.0 build 50

## What changed

Research opens on Overview on iOS. The main navigation includes Ask AURYN, and the technicals view arranges daily readings and price levels to fit the available space. The decision card explains why an attractive valuation may still require a recovery. The web and native comparison rows use the same published Atlas fields. The installed web app offers Research, Portfolio, Watchlist and Alerts shortcuts on compatible hosts.

The 52-week closing range and drawdown use one calendar window. Completed monthly PACE eligibility and current forming readings remain distinct. The cash-flow model requires corroborating sales forecasts for exceptional first-year growth. Price, business health, valuation and timing have separate tests. A high-sensitivity estimate cannot independently justify an entry.

The original 13 failures came from one omitted import affecting nine shared render tests, one release-note length check, an older recovery-message format and two outdated test inputs. The updated tests check the recovery price and distinguish a missing forecast from corroborating evidence. New regression tests also protect listing identity and the compact decision card. The native comparison adapter now returns all seven Atlas fields. The native options simulator again uses the shared cash and position ledger with quote-date and premium checks. All 48 simulated transitions matched the web. JavaScriptCore ran the six sample companies and handled a missing quote. The extended metric suite passed 418 cases, including 384 synthetic instruments.

## What passed

| Area | Recorded result |
| --- | --- |
| Web suite | 3,304 passed, zero failures, cancellations or skips. The four-shortcut manifest was also rechecked in 14 focused tests. |
| Release | Data audit, strict lint, formatting, TypeScript, production build, 80 generated pages and API checks passed. Next.js reported an ESLint plugin detection warning. Standalone ESLint passed with zero warnings allowed. |
| Screens | 40 routes at 320, 402, 820 and 1,440 px. All 160 layout checks passed. All 1,328 populated Overview and Valuation renders passed. |
| Mobile | Verified the R86.1 to R86.2 update, matching manifests, offline fallback and cache contents on local Chromium. The isolated final decision cards passed 320 and 390 px checks. Investor views passed 60 light and dark layout and contrast checks. |
| Native | Project and asset references, Swift syntax parsing, JavaScriptCore smoke tests and native calculation checks passed locally. No Apple compiler, simulator, device, signing or push delivery verification was available. |
| Portfolio | 64 stocks, 16 ETFs and 3 crypto pairs. 166 simulated lots grouped into 83 holdings. Both engines agreed on all 129 chart observations and 83 holding contributions. Archived prices, simulated quantities and costs. |
| Wider sample | 600 other companies. All 664 stock decisions, scenarios, date and price bases, PACE, holding contexts and technical comparisons matched across the web and bundled iOS engine. Published peer comparison records also matched. |
| Symbol substitution | Changing the ticker while preserving the business profile and values caused zero decision or valuation changes in these 664 records. Sparse profiles outside this set can still use fallback classifications. |

## Metrics and limits

- Independent PACE calculations matched 664 records across 958,692 daily observations. 653 had current levels, 11 lacked sufficient history and 67 were awaiting a monthly close. Missing readings are explicitly tested.
- Independent daily calculations matched 10,621 numeric readings across 16 series including MACD, Bollinger bands, Wilder ATR, ADX, ROC, relative volume and closing drawdown. Three values were correctly missing. Separate checks covered daily and weekly moving averages, RSI, six Fibonacci levels, 511 trailing and 527 forward P/E values.
- 501 displayed Atlas ranges, 155 analyst ranges, 8 without a qualifying range. All 64 portfolio stocks had a range, including 51 Atlas and 13 analyst. A high-sensitivity or analyst estimate is not confirmation of fair value. A valuation-only entry on short history is reported separately from PACE eligibility.
- 815 underlying scenario triples were recalculated from recorded model inputs with a tolerance of $0.000001 per share. All 450 selected forward EPS inputs and 21 forward revenue inputs matched the saved source records. No selected fiscal end fell inside 90 days. The 507 calculated models include six withheld from the Atlas display.
- 555 comparable trailing EPS pairs had 53 material source differences under the existing threshold. 542 of 543 reconstructions from rounded financial statements were within one cent. COR differed by three cents. The selected EPS and four reported quarters agreed there.
- 649 closes agreed with a same-listing SentiSense quote within half a cent. Fourteen OTC observations differed and remain flagged. A mismatched share class was excluded from the secondary quote and analyst comparison. The primary daily close is retained. The corrected record was replayed separately and passed both calculation engines. No price or valuation was averaged across listings.
- 639 of 640 comparable provider analyst means were within 5%. The saved external comparison used 249 Footnte observations for the initial 250 companies. Across 219 comparable forward P/E figures, 214 were within 0.1×. The median absolute trailing EPS difference was $0.01 on 239 comparable pairs. The median fair-value gap remained 35.6% on 207 comparable pairs. Model assumptions differ. These checks establish calculation consistency and comparison coverage. They do not measure future returns.

## Data and reproduction

The two archived batches cover the same market close. The 250-company snapshot uses 01:15 UTC, and the later 414-company snapshot uses 03:20 UTC on December 25, after those records arrived. The offline replay rejects provider observations dated later than the selected snapshot. The 250 and 414 suffixes identify the disjoint batches. Original export filenames ending in 250 are retained for compatibility.

The parent verification/r86 directory contains the first batch and older historical materials. This directory contains the current results. The external comparison uses previously saved observations. See public-checks.md for supplementary quote checks. Quotes, analyst targets, valuation assumptions and user-specific holdings are separate. No provider export directories, brokerage lots, credentials or private portfolio report are included in this project.

The source checks run with Node 24 and Python 3. The private replay requires authorized local provider exports. The independent arithmetic is in metrics.py, studies.py, forward.py and the adjacent r86 checkers. The grouped portfolio test accepts symbols and recorded histories. See each script header. The 40-route browser run used an isolated loopback preview with demo data. The final card-specific runs used archived records. A separate unmodified production build was tested with previews disabled.
