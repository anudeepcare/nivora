# AURYN R86.3 · Valuation and financial forecasts

Private source for review · December 24, 2026 US close · Web/PWA 1.1.0-rc.2 · iOS 0.22.0 build 51

## What changed

Open Research → Valuation. The earnings and cash-flow bases now show how far apart they are and whether Atlas uses both. Compare another estimate accepts a positive per-share amount in the same currency. It reports 100 × (Atlas base / input − 1) and whether the input lies within the bear-to-bull range. It resets on a company change and has no effect on fair value, Pace or account data. When the app is showing an analyst fallback, the comparison stays hidden.

The four-quarter table uses the last reported period as the starting point. Trends remain separate from consensus and valuation. The local calculation needs no new data provider or AI calls. Explicitly dated USD operating statements qualify for sales and cash estimates. The historical report series qualifies separately for EPS. Missing dates, listing or currency conflicts and insufficient post-split EPS history can suppress rows. For the current 207 companies, 204 had at least one qualified trend. CCL, DE and HPQ had none.

- Sales use the latest annual growth rate, limited to a 25% increase or decline. Free cash flow uses the same rate when the prior and latest cash flow and net income are positive. Cash flow is operating cash less capital spending, which may differ from a company’s own definition.
- EPS uses eight consecutive observations from the same provider earnings series. It carries forward half of the smaller same-direction change supported by the annual total and four times the median seasonal change. Opposing changes yield a flat starting estimate. The output can be negative. Reconciled diluted EPS may differ from the series used to calculate report-date multiples.
- The earnings and sales models adjust for cycles in log space. The updated rule separates historical shifts from forecast changes, keeping fitted value increasing in a positive forecast when the other inputs are fixed. Weights disclose concentration after the most recent multiple is blended in. A concentrated result still deserves caution.
- If comparable weighted shares are absent, the cash-flow model can use two filed fiscal-end counts on a matching post-split share basis. This replaced the 1% assumption for 35 of the 207. Foreign listings, conflicting counts and dates that fail validation cannot use this fallback.
- The model classifier no longer contains lists of tickers for incomplete sector profiles. Business descriptions, industry, sector and asset type determine eligibility. Unclassified automatic estimates carry a sensitivity warning.

## How to read the comparison

The same 207 stocks were selected before evaluating the new model. Absolute percentage distance uses Footnte’s value as denominator. Median distance moved from 35.620% to 35.496%. There were 95 smaller differences, 42 larger and 70 unchanged. The symmetric median distance is 37.83%. This is still substantial disagreement. Two internal estimates were withheld from the product, so the published subset is 205. In 28 of 72 cases where Atlas has a directional label, Footnte’s displayed value falls beyond the opposite side of the same ±10% band. The other observations include sensitivity cases and neutral readings.

The reference file contains observations for comparison only. The shared engine never consults the reference file or a peer value. The 207 records include 98 combined bases, 89 earnings-led bases, 12 cash-flow bases and eight relative sales sensitivities. The 187 earnings models include 26 where cash flow is shown only as a stress test. Agreement with any single site is not an objective function. No intrinsic value can be observed at the close.

- [Source checks](source-check.json) include 159 Google Finance, 133 Yahoo Finance, six Perplexity Finance and three additional checks. These overlap. Every close has a public observation within half a cent. CEG at $280.655 and KTOS at $33.605 fall on rounding boundaries. Google rounded KTOS to $33.60 and Yahoo to $33.61. Coverage is by listing and regular close only. The auditable URLs can change later. The sources can share upstream providers.
- [Footnte checks](footnte-public-check.json) reconcile five published component sets. The separate editable projection tools use different inputs. The public pages did not provide a time series of original valuation vintages.
- [Perplexity checks](perplexity-check.json) preserve unscored EPS and forward P/E observations without assuming a fiscal horizon. Claude was not run on any private inputs. A comparable public Claude quote series was unavailable. ChatGPT performed analysis, not a separate market-data feed.
- [Forecast studies](earnings-study.json) record 27 reversals eliminated in the comparison panel and 14 in the other sample. In 2,606 overlapping historical report pairs for 193 of the 207, the simplified earnings test gave 11.74% median next-report price error, compared with 11.56% previously and 10.18% for unchanged price. It repeats the latest quarterly EPS to replace an unavailable vintage. This test provides no evidence of superior price prediction.
- [Sales](sales-study.json), [EPS](fiscal-eps.json), [cash flow and dilution](cash-and-dilution.md) and [share-count evidence](fiscal-share-study.json) isolate the inputs. In the additional sample, median annual sales error was 5.54% versus 9.08% with unchanged sales across 266 companies. In the primary group uncapped growth did better on median error. The robust fit and exploratory blend were mixed and were not promoted. EPS median absolute error divided by starting price went from 0.677% to 0.580% in 3,342 windows in the additional sample, while mean error edged up from 1.556% to 1.557%. The EPS rule was explored on these records. Capped cash-flow mean error scaled by starting sales was 5.234% versus 5.313% flat among 213 additional firms. A halving rate for future dilution had mixed results versus a zero-change control and lacks five-year confirmation. It remains a research alternative.

Historical studies use current-vintage provider records, dated filings and current sample selection. Revised data, survivorship, related securities and overlapping windows limit generalization. The historical methods reviewed go back to early fundamental analysis. These company histories do not provide a 1930-to-present test. The model is neither a guaranteed return nor a buy instruction.

## Verification and reproduction

The complete suite passed 3,315 tests. The extended native calculation checks passed 418 cases, including 384 generated instruments. JavaScriptCore ran the sample records. The native project still requires a Mac for compilation and device testing. TypeScript, lint, formatting, the data audit, 80 static pages, API checks and a local Chromium R86.2 to R86.3 PWA update with offline fallback passed. Next.js emitted its ESLint plugin detection warning. Standalone ESLint allowed no warnings. API checks use synthetic transports. [Screens](screens/) show isolated decision and valuation components from Chromium with archived inputs. These are not native screenshots.

The 664 company sample contains 64 portfolio equities and 600 other stocks. Web and native JavaScript matched. Symbol substitution did not change valuations or decisions. Separately, 550 stocks had one or more financial projection rows, including 515 EPS, 445 sales and 336 cash-flow estimates. The calculation bundle and web returned identical displayed rows for all 664. All 1,328 populated Overview and Valuation server renders passed. Independent Python recalculation of 813 scenario triples found maximum absolute arithmetic deviation below $0.000001 per share. The audit used archived observations, with 502 published Atlas ranges, 154 analyst ranges and eight lacking a qualifying range. The earlier R86.2 report covers ETFs and crypto. Those instruments were outside this release’s equity study.

For the paired prospectively scored panel, use Python 3.10 or newer in this directory.

```sh
python3 prospective.py --check
python3 prospective.py --self-test
python3 prospective.py --help
```

The 207 observations in paired.json are frozen. At the 2027-06-24 and 2027-12-23 closing sessions the evaluator can compare model rankings with realized split- and dividend-adjusted USD returns, including delistings, on identical sets. Both horizons remain unobserved. No network job is scheduled. Follow the CSV format documented in prospective.py. The scripts record the ranking, high-minus-low return spread and paired uncertainty estimates. This checks usefulness for ranking. It cannot prove intrinsic value.

For private replication using the archived EODHD and SentiSense inputs, the replay and arithmetic checks in ../r86 are still used. Run the study scripts with the licensed input directories described in each header. Each replay needs its original cutoff. The two UTC times were 2026-12-25T01:15:00Z and 2026-12-25T03:20:00Z. The paired script requires separate old and current private audit exports. Do not publish raw data or account records. The archives contain no private holdings quantities or API keys.

## Method references

- [CFA Institute, Equity Valuation](https://www.cfainstitute.org/sites/default/files/-/media/documents/book/rf-publication/2017/rf-v2017-n4-1-pdf.pdf) for earning power and margin of safety.
- [Gordon and Shapiro growth model](https://www.cfainstitute.org/sites/default/files/-/media/documents/book/rf-publication/2016/rf-v2016-n4-1-pdf.pdf) for the constant-growth perpetuity principle. The application uses per-share cash flow in a ten-year scenario, with explicit dilution and discount assumptions.
- [Damodaran, NYU Stern](https://pages.stern.nyu.edu/~adamodar/pdfiles/papers/ch6N.pdf) on growth, reinvestment and return on capital. A sustained sales growth rate does not by itself establish long-term cash generation.
- [CFA Institute, residual income](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/residual-income-valuation) for the need to account for equity capital. A generic operating cash-flow model is excluded for financial firms.
