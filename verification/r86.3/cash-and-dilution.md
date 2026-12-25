# Cash flow and dilution checks

The export date is December 24, 2026. The primary group contains 250 issuers. A separate comparison group contains 414 additional issuers, with no repeated symbols. No candidate was selected to match a share price, a third-party valuation or a portfolio return. Both groups have been studied under other rules. These fixed cash-flow and dilution alternatives use no coefficients fitted to either group.

## Next four quarters of cash flow

C is trailing operating cash flow less the absolute value of capital expenditure. R is trailing revenue. Each trailing year contains four consecutive quarters. The sales growth rate g equals R divided by the prior year's R, minus one, limited to the range −25% to +25%. The four forecasts are

- Unchanged cash flow of C.
- Capped growth of C × (1 + g), preserving the latest cash margin.
- Half growth of C × (1 + g/2), the midpoint of the first two forecasts.
- Median margin of R × (1 + g/2) × median(Cᵢ / Rᵢ) over the last three completed four-quarter periods.

The comparison uses mean absolute forecast error as a percentage of trailing revenue. Each issuer contributes its latest eligible forecast once. In each table, lower values mean smaller errors. The four-way comparison requires three historical years for every candidate.

| Group | Issuers | Unchanged | Capped | Half growth | Median margin |
| --- | ---: | ---: | ---: | ---: | ---: |
| Primary | 140 | 8.166 | 7.205 | 7.598 | 8.419 |
| Additional | 213 | 5.313 | 5.234 | 5.169 | 5.768 |

The additional group shows a 0.065 percentage point mean improvement with half growth over capped growth. Half growth reduced the absolute error for 103 issuers and increased it for 110. The median symmetric percentage error rose from 20.81% to 23.20%. The primary group favored capped growth. These results support keeping capped growth as a simple reference. A single-year calculation remains an uncertain forecast. The three-year median margin produced higher mean errors in both groups.

### Later outcome years

This table also includes issuers that have only two complete years of past statements. Every issuer contributes at most one forecast per outcome year. The time periods can overlap across years, and 2026 includes only results filed through the cutoff.

| Outcome year | Group | Issuers | Unchanged | Capped | Half growth |
| --- | --- | ---: | ---: | ---: | ---: |
| 2025 | Primary | 132 | 5.287 | 4.611 | 4.866 |
| 2025 | Additional | 204 | 5.754 | 5.553 | 5.599 |
| 2026 | Primary | 134 | 8.330 | 7.298 | 7.737 |
| 2026 | Additional | 208 | 4.688 | 4.597 | 4.539 |

The machine-readable results include earlier outcome years, signed errors, median absolute errors and symmetric percentage errors. Negative realized cash flow remains in the test. The exercise omits historical analyst overrides. It tests aggregate company cash generation, before division by shares or discounting.

## Three-year share dilution

Let d equal fiscal-end shares divided by shares one year earlier, minus one. Set negative d to zero and exclude d above 15%. The constant forecast compounds d in each of the next three years. The fading forecast compounds d, d/2 and d/4. Each forecast is compared with the cumulative change in fiscal-end shares over the next three years, floored at zero. A zero forecast helps show how often the target is at that floor. The table gives mean absolute error in cumulative percentage points, using the latest eligible window per issuer.

| Group | Issuers | Constant | Fading | Zero | Fading better / worse / tied vs constant |
| --- | ---: | ---: | ---: | ---: | ---: |
| Primary | 102 | 0.984 | 0.845 | 0.816 | 15 / 4 / 83 |
| Additional | 177 | 5.773 | 5.421 | 5.332 | 41 / 10 / 126 |

For the 51 additional issuers with positive starting dilution, the median absolute error fell from 1.467 to 0.807 percentage points with fading. A zero forecast had lower mean absolute error in both full groups. Many actual changes were zero after applying the floor. The test provides evidence against automatically carrying the last increase through every year. It leaves the best long-run assumption unresolved. Only four additional issuers with off-calendar quarter ends had a positive starting rate. No eligible five-year window was available.

The dilution results include a sensitivity using the median of four recent year-over-year share changes. Its mean absolute error was lower than constant in the primary group and higher in the additional group. Annual forecasts from constant and fading are identical in year one. The comparison concerns fiscal-end counts. Period-average diluted shares, terminal share growth, fair value and investment returns require separate evidence.

## Eligibility and limitations

The studies require dated USD filings, two profitable years of positive revenue and free cash flow, and comparable quarterly and annual spans. They exclude financial services and real estate issuers. The median-margin variant also requires positive third-year revenue. The share study drops possible changes in share units from subsequent splits. Its outcomes require a dated fiscal-end share count, without requiring positive future operating results.

Inputs must be filed before the first forecast quarter closes. A portion of that quarter can already have elapsed. The exports contain the latest statement revisions and currently covered companies. Filing dates constrain which periods enter the forecast, but cannot undo revisions or survivorship effects. The cohorts are separate issuer groups drawn from the same historical period. The checks do not reconstruct a live historical trading universe.

## Reproduction

Use Python 3.10 or later from this directory. Replace PRIMARY_DIR and ADDITIONAL_DIR with paths to two disjoint directories of licensed EODHD fundamental exports from the same date, one *.fund.json file per issuer. Each command emits aggregate JSON only. No source financial statements, account records or credentials are bundled.

```sh
python3 cash-forecast-study.py PRIMARY_DIR ADDITIONAL_DIR > cash-forecast-study.json
python3 dilution-horizon-study.py PRIMARY_DIR ADDITIONAL_DIR > dilution-horizon-study.json
```
