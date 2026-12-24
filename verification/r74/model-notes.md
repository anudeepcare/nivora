# Model and data checks

## How to read the three cases

Qualified Atlas cases are present-value estimates. A separate fiscal sensitivity can use dated, matching EPS bounds and a compatible or price-implied P/E. The revenue method requires a usable share denominator, matched cash and debt and a reconciled enterprise-value multiple. It accounts for assumed dilution. The shared projection rejects out-of-order cases, future estimates, expired prices and the existing extreme revenue thresholds of 20× EV/revenue or a base above three times the reference. Conditional cases cannot supply independent fair value or determine a buy signal.

The share bridge accepts a recent quarterly weighted diluted count as a disclosed revenue sensitivity proxy only for US common stock with no balance-sheet share field. It requires consistent units, a valid date no older than 120 days, no intervening split and corroborating share count within 10%. The current undated count alone cannot become the denominator. This bridge cannot establish market-cap reconciliation or supply Atlas cash flow per share.

## Estimate ingestion

Annual periods may arrive grouped, date-keyed or indexed. The calendar fallback can replace an incomplete annual cohort. It retains quarterly records separately and never splices forecast ranges across analysts. A missing currency field on the alternative estimates endpoint is accepted only for the documented response with matching ticker, US listing, independent USD reporting, USD quote and dated annual rows. An explicit null currency cannot use that exception. Revenue is in whole dollars, with its own analyst count. Annual EPS from the alternate cohort has no verified basis matching the primary historical series and cannot drive an independent historical P/E valuation.

Provider contract references

- [Estimate fields, period labels and units](https://sentisense.ai/docs/api/analyst-ratings/)
- [Fiscal trend response and numeric strings](https://course.eodhd.com/lessons/co-estimate-trends)
- [Company financial field glossary](https://eodhd.com/financial-academy/financial-faq/fundamentals-glossary-common-stock)

## Regression fixture changes

- The earnings-entry fixture now supplies seven quarters and four dated trailing P/E observations, with the cash-flow denominator removed to isolate earnings. Removing one observation or supplying an unmatched alternate cohort yields Review even at the same price.
- Conflicting shares still leave an EPS sensitivity visible. Its current multiple cannot produce independent fair value.
- A deliberately extreme low price in the sample triggers the existing High sensitivity guard. The eligibility and share-class alias fixtures use a price inside the guard. The extreme case separately asserts Review.
- The prior studio fixture was overvalued. The test asserts Wait and Hold, then improves operating cash flow in the synthetic sample and verifies a qualifying entry.

These checks test arithmetic, input handling and decision consistency. They do not measure future return accuracy. The added issuer-shaped cases use synthetic data. No claim about current issuer coverage follows from them.

## Atlas inputs and limits

The implemented methods are in `lib/atlas-value-v2.ts`. These are AURYN assumptions. [Footnte’s public introduction](https://footnte.com/) describes four models without the formulas and company inputs required to reproduce its estimates. A visual comparison cannot validate a price.

| Input | Bear | Base | Bull |
|---|---:|---:|---:|
| Cash-flow proxy starting amount per share | 85% of qualified cash flow | 100% | 100% |
| Initial growth relative to the base, before caps | −8 pp | unchanged | +7 pp |
| Initial growth bounds | −40% to 15% | −25% to 25% | −20% to 32% |
| Annual discount rate | 13% | 10% | 9% |
| Terminal growth before dilution | 1.5% | 2.5% | 3% |
| Annual dilution | Base + 2 pp, capped at 20% | Model input | Model input |
| Earnings model P/E percentile | 25th | 50th | 75th |
| Earnings model EPS | Eligible low or 80% of mean | Mean | Eligible high or 120% of mean |

The cash-flow proxy takes the mean of revenue growth and cash growth, with the latter limited to −25% through 35%. Revenue growth stands in when cash growth is absent. Projection growth moves linearly from the initial assumption to terminal growth over ten years. Each year, cash per share changes by (1 + growth) / (1 + dilution). The calculator discounts those annual amounts and the dilution-adjusted perpetuity. This proxy is particularly sensitive to starting cash generation, reinvestment and the discount rate.

The earnings model requires at least four compatible historical observations and a qualifying annual EPS forecast with at least three analysts. It discounts EPS × historical P/E to the present. A missing valid bound can use the explicit 20% EPS stress assumption. This differs from the separate price illustration control. When both methods qualify, Atlas averages each case. If their base values differ by a factor greater than 2.5, the earnings method leads and the view is marked high sensitivity. A base above 250% or below 25% of the market reference also triggers that warning.

If Atlas and the supported fiscal sensitivities fail, the target importer checks the US listing, ticker, currencies, chronology, splits and the ordering of a single dated low/mean/high cohort. The secondary feed must be a full eligible response. The target count, when available, is independent of recommendation totals. A range more than 120 days old is withheld. See [the provider’s response contract](https://sentisense.ai/docs/api/analyst-ratings/).

If the pricing illustration is the only option, the three prices are reference × (1 − move), reference, and reference × (1 + move). The initial move is 10% and the control offers 5%, 10%, 20% or 30%. Without a usable reference, an eligible range can still appear in native EPS or revenue units. The illustration has no effect on Atlas or Pace. No projected dollar cases should be inferred from a contract announcement without evidence of delivery, margins, capital requirements and financing.

## What was measured

The historical reference comparison in `pace-reference.json` reproduced 995 eligible reference records. Of 223 cases held out from fitting, 205 agreed with the reference and 18 differed. That measures rule agreement only. It does not measure how often a position made money. The 50-symbol replay checks mathematical consistency of recorded inputs and outputs. Neither replay provides current coverage or a forward prediction score.
