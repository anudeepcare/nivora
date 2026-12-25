# R87.0 Financial Evidence: Point-in-Time and Source Scope

Evidence reviewed December 25, 2026 (America/Chicago). This is a source reconciliation and deterministic replay, not a prediction-accuracy test. No issuer-specific changes, forced external matches, or assumed data fields have been installed in calculations.

## Valuation methodology

- Aswath Damodaran, *Investment Valuation*, chapter 14, [Free Cash Flow to Equity Discount Models](https://pages.stern.nyu.edu/~adamodar/pdfiles/valn2ed/ch14.pdf): full FCFE incorporates net debt financing along with reinvestment and equity earnings. A simple reported operating-cash-flow minus capex model is only a cash flow proxy, under an explicit zero-net-borrowing assumption, and should not be identified as comprehensive FCFE. Enterprise cash-flow valuation instead requires appropriate operating cash flows, capital costs and an explicit equity bridge.
- [SEC Financial Statement Data Sets](https://www.sec.gov/data-research/sec-markets-data/financial-statement-data-sets): filed facts have reporting periods, units, availability dates and filing context; fiscal-period reconstruction must avoid mixing incompatible cumulative-data vintages.
- R87 protects dates and filing vintages, normalizes capital expenditure outflow signs, validates share denominators and split timing, prevents numeric overflow and attaches explicit financing/interest-coverage sensitivity flags. Existing forecast cases were not re-tuned to benchmarks.

## Prior unresolved feed rows: actual filings versus competing definitions

All figures are USD millions; Q3 calendar 2026 / period ended 2026-09-30, including McKesson's fiscal Q2 FY2027. These are independent public cross-checks of the saved R86.9 feed review, **not live-provider tests or ticker overrides**.

| Company/metric | Cached filing-side figure | Cached comparison figure | Independent result and definition |
|---|---:|---:|---|
| BAC revenue | 28,689 | 47,766 | Standard bank revenue net of interest expense = 29,958; after the 1,269 credit-loss provision = 28,689. Comparing gross interest-inclusive revenue with either net definition is invalid. |
| CAT FCF | 3,288 | 3,655 | Q3 CFO = 10,593−6,241 = 4,352; non-leased-equipment capex = 2,012−1,315 = 697; leased-equipment capex = 1,214−847 = 367. Subtract both = 3,288; exclude leased-equipment spending = 3,655. Both explainable, but different capex scopes. |
| MCK FCF | 2,947 | 3,005 | Issuer Q2 FY2027 presentation: CFO 3,070 minus capex 123 = 2,947. |
| MSCI FCF | 385.4 | 422.7 | Issuer Q3 release: CFO 436.1 minus capital expenditures 50.7 = 385.4. |
| ZBH FCF | 372.5 | 484.2 | Issuer Q3 release: CFO approximately 560.0; reported FCF 372.4. Cached 372.5 is within 0.1 of issuer reported FCF. |

Source links:

- BAC: [Third Quarter 2026 earnings release, SEC Exhibit 99.1](https://www.sec.gov/Archives/edgar/data/70858/000007085826000481/bac09302026ex991.htm).
- CAT: [Third Quarter 2026 earnings release](https://www.caterpillar.com/content/dam/caterpillarDotCom/releases/3q26/3q26-caterpillar-inc-financial-results.pdf); [Second Quarter 2026 earnings release](https://www.caterpillar.com/content/dam/caterpillarDotCom/releases/2q26/2q26-caterpillar-inc-financial-results.pdf). Consolidated cash flow statements, not operating segments.
- MCK: [Q2 FY2027 investor presentation, cash-flow reconciliation](https://s24.q4cdn.com/128197368/files/content_files/MCK-Q2-FY27-Presentation_FINAL.pdf#page=13) and [SEC earnings exhibit](https://www.sec.gov/Archives/edgar/data/927653/000092765326000279/mck_exhibit991x9302026.htm).
- MSCI: [Third Quarter and Nine Months 2026 earnings results](https://msci.gcs-web.com/news-releases/news-release-details/msci-reports-financial-results-third-quarter-and-nine-months-11).
- ZBH: [Third Quarter 2026 earnings release, SEC Exhibit 99.1](https://www.sec.gov/Archives/edgar/data/1136869/000119312526446145/zbh-ex99_1.htm).

The five source differences are now analytically reconciled/identified. The cache itself was not edited. BAC's normalized standard revenue does not become 29,958 automatically without explicitly dated, reported component facts; do not infer provision simply by subtracting conflicting vendor records. CAT's difference is not estimation error if each source accurately labels its own capex scope.

## APP and META finance leases and valuation

TTM ended 2026-09-30, reconstructed from FY2025 + nine months 2026 − nine months 2025. USD millions.

| Company | CFO via SEC filing | Cash purchases PP&E | Finance lease principal | Issuer-defined FCF (CFO − purchases − lease principal) | Saved engine's reported-capex proxy |
|---|---:|---:|---:|---:|---:|
| APP | 4,903.009 | 9.504 | 15.838 | 4,877.667 | 4,867.215 |
| META | 133,087 | 104,438 | 3,523 | 25,126 | 28,650 |

META's cached CFO is 133,088 (one million quarter rounding). APP's cached reported capex is 35.794. Each issuer's supplemental FCF convention includes finance lease principal. A vendor's capital expenditure bucket is not necessarily the issuer's PP&E/finance-lease definition. For META the lease-inclusive method is materially lower, illustrating why a proxy cannot be advertised as a full FCFE model. Without a complete, consistently normalized lease and debt fact schema, R87 does not estimate the missing categories or force values toward competitor estimates.

- APP: [Q3 2026 Form 10-Q](https://www.sec.gov/Archives/edgar/data/1751008/000175100826000069/app-20260930.htm); [2025 Form 10-K](https://www.sec.gov/Archives/edgar/data/1751008/000175100826000010/app-20251231.htm).
- META: [Q3 2026 Form 10-Q](https://www.sec.gov/Archives/edgar/data/1326801/000162828026066773/meta-20260930.htm); [2025 annual report](https://www.sec.gov/Archives/edgar/data/1326801/000162828026025534/meta-12312025x10kars.htm).

R87 reproduces the saved R86.9 APP base estimate $458.68 and META base estimate $675.43. Both carry high-sensitivity status. They are model outputs, not independently established intrinsic values; the older screenshots are not the R86.9 numerical baseline.

## Actual verification

- `tests/r87-financial-vintage.test.mjs`: 9 targeted regression tests passed.
- `financial-replay.json`: 664 saved research records; 664 exact web/iOS parity across raw Atlas, published Atlas, displayed scenario and latest financial period results. 647 complete cash-flow identities valid, 17 unavailable, zero invalid. Eight corrected filing availability dates; no latest core financial amounts changed.
- 500 of those records had an eligible published valuation before and after; all 500 case values unchanged. 378 high-sensitivity records before and after. 2 non-operating-profit warnings and 16 limited-interest-coverage warnings added to the specific explanations, already classified sensitive.
- This is a historical cached-input replay, not a freshly downloaded universe or a live quote/earnings audit. No new external benchmark median or forward-prediction accuracy claim. Independent methodologies and comparison sites do not supply an observable true intrinsic value.
- iOS shared calculation bundle synchronized via `node scripts/sync-ios-r87-finance.mjs ../ios`; second run reported no changes.

Remaining genuine scope: consistent provider facts for finance leases, net borrowing, bank provision and interest revenue/expense would allow richer model inputs and independently sourced live reconciliation. Until provided, keep those distinctions and limitations visible; do not substitute estimates for absent facts.
