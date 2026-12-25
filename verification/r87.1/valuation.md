# R87.1 Atlas — valuation methodology and verification

## Model changes compared with R87.0

R87.0 correctly defended statement provenance, unit/date integrity and cross-platform parity; it did not change published valuation amounts in its saved 664-record replay. R87.1 alters the economics of the cash-flow model, without ticker rules, market-price targeting, third-party valuation inputs, or fitted benchmark coefficients.

1. **Model transitory net equity issuance explicitly.** R87.0 extrapolated one observed annual rate of net share growth through every forecast year and into perpetuity. A one-year equity financing decision should not automatically become a permanent claim-dilution rate. R87.1 preserves year-one share growth, then fades its excess above the existing 1% fallback assumption with a one-year half-life, reaching the stable rate in year 10. Stable rate is the smaller of observed and 1%; a measured zero remains zero. Missing observations retain the previous 1% assumption. The terminal denominator and reverse-growth calculation use the same terminal per-share growth. The bear case retains an additional 2 percentage-point financing-issuance stress. These are assumptions, not measured future net issuance.
2. **Recognize the economic cost of compensation paid in shares where observed net issuance is zero.** A firm may keep its share count flat (or reduce it) by repurchasing equity that offsets stock-award dilution. The historical share denominator incorporates past issuance and repurchase; it cannot capture the economic cost of future compensation. With a reported positive SBC fact and a confirmed nonpositive net share-growth observation, the cash valuation projects equivalent cash compensation instead of treating all reported FCF as distributable to existing owners. Historical gross cash flow and FCF screens remain unchanged. Where future net share growth is already projected, SBC is not additionally deducted; the source cannot allocate share issuance between awards, financing, acquisitions and offsetting repurchases. Material unresolved overlap is a sensitivity warning. If current or mature owner-cash margin is nonpositive, the margin-based cash model is excluded, not replaced with a price target; separately eligible earnings methods remain available.
3. **Separate capital-spending normalization from employee cost.** An exceptional current capex outflow can depress reported gross FCF while compensation remains substantial. Do not multiply the entire normalized cash valuation by the current SBC/FCF ratio. The model uses the same sales path but independently tracks SBC as a fraction of sales. Where 3–5 contiguous, compatible, already-filed annual SBC/sales observations are strictly positive, only the exceptional share outside both the observed range and conventional Tukey outlier fence normalizes toward the earlier range during the 10-year fade. Missing, zero, conflicting or incompatible history does not establish a recurring margin. Otherwise the current SBC/sales ratio stays flat. The adjustment targets neither price nor a competitor number.
4. **Do not confuse these choices with a full FCFE/WACC model.** Cash after reported capex remains a proxy under a zero-net-borrowing assumption. Debt-maturity, finance lease, comprehensive reinvestment, grant-level dilution and future financing schedules are incomplete. A 9% / 10% / 11% rate sensitivity still reprices identical base cash and earnings assumptions; bear/base/bull discount rates remain 13% / 10% / 9%. These are disclosed cost-of-equity hypotheses, not issuer-specific measured costs. The independent earnings multiple estimate, evidence-family applicability and existing capped blend remain unchanged. Historical market multiples are relative valuation; they are not independent truth about intrinsic value.

### Equations (cash projection)

Let C be gross reported trailing FCF per share; d be observed one-year net share growth floored at zero, or prior 1% fallback if unavailable. Let stable d = min(d, 0.01). For years 1 through 10, the transient issuance weight is:

\[
 w_t = \frac{2^{1-t}-2^{-9}}{1-2^{-9}}, \quad d_t=d_{stable}+(d-d_{stable})w_t.
\]

After year 10, use stable d. Cash per share grows by the company cash/revenue growth factor divided by 1+d_t. The continuing growth is (1+terminal company growth)/(1+stable d)−1. The existing convergence, discounting and ordering safeguards remain.

For flat net shares, let s be SBC/current FCF, let m be the old normalized gross FCF margin/current gross FCF margin and let sM be the modeled mature SBC/sales divided by current gross FCF/sales. The new starting cash is C(1−s) and mature margin factor is (m−sM)/(1−s). Consequently, for the same company growth and discount path, the base PV is the **gross cash PV minus the separately projected stock-pay PV**. This equivalence is tested directly, including extreme current ratios and midyear discounting. An earnings-method estimate already reflects its provider earnings basis; blending that independent estimate with an economic cash valuation does not subtract compensation twice.

The bear and bull cases retain their stress choices, including capex/margin sensitivity. No model claims a precisely observable intrinsic value.

## Independent methodological references

- Aswath Damodaran, [Free Cash Flow paper](https://pages.stern.nyu.edu/~adamodar/pdfiles/blog/FreeCF.pdf), p. 14: share-based compensation is an in-kind cost to owners, not a costless recurring earnings add-back.
- Damodaran, [Employee options and stock-based compensation in valuation](https://pages.stern.nyu.edu/~adamodar/pdfiles/eqnotes/valopt.pdf): project compensation as a share of revenue and account for future expense rather than making employees costless.
- Morgan Stanley Investment Management / Counterpoint Global, [Stock-Based Compensation](https://www.morganstanley.com/im/publication/insights/articles/article_stockbasedcompensation.pdf), p. 8: distinguishes expensing compensation in cash models from separately allocating future equity claims; do not apply both approaches to the same awards.
- CFA Institute, [Free Cash Flow Valuation](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/free-cash-flow-valuation): enterprise vs. equity cash flows require the proper discount rate and financing/equity bridge.
- Damodaran, [Excess Returns and Terminal Value](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/valquestions/termvalueexreturns.htm): sustainable growth requires capital reinvestment and an associated return. The R87.1 partial data schema does not justify inventing ROIC or a complete reinvestment schedule; retaining a clearly labeled cash proxy is preferable.
- Actual archived internal study in `../r86.3/cash-and-dilution.md` and `../r86.3/dilution-horizon-study.json`: on two disjoint historical issuer cohorts (102 and 177 eligible), the mean 3-year cumulative dilution error of a constant trajectory was 0.984 and 5.773 percentage points, versus 0.845 and 5.421 under the tested fading trajectory. The zero-rate alternative also performed well (0.816 / 5.332); no eligible 5-year window existed. This is evidence against indefinite extrapolation of one-year dilution, not evidence of future fair-value accuracy. R87.1 uses a cautious nonzero stable cap of 1% where observed dilution is at least 1%, not the study's exact zero-terminal alternative.

## Actual source replay — 210 public companies

The original R86.9 independent valuation-reference panel was recovered from the user's saved research report. The exact dated underlying provider fundamentals, prices, split evidence and available forecasts were obtained and normalized into trusted private Research maps by the release verification workflow; the prior report's baseline is reproducible on the matched cohorts. No raw licensed vendor data, personal positions, credentials or report-specific values enter the shipped engine.

- `financial-parity.json`: 210/210 exact web/native JavaScript parity in raw Atlas, publication outcome, displayed scenarios and latest financial periods. FCF arithmetic identities: 209 valid, one unavailable, zero invalid. No reported core financial amounts changed.
- 207 published eligible cases in both baseline and candidate; 82 had changed numerical scenarios. Fifteen status changes, from 168 to 183 high-sensitivity raw model records. The other three records remain withheld under existing publication/model gates.
- APP base 458.68 → 442.01; cash proxy 486.55 → 453.22, earnings value unchanged at 430.80. High sensitivity retained because treatment changes the price-relative band.
- META base 675.43 → 499.26; cash proxy 687.66 → 335.33, earnings value unchanged at 663.20. With a large investment-driven reduction in current gross FCF and material SBC, the normalized gross cash margin is not wholly owner cash. High sensitivity remains. Independent values vary widely, so the smaller estimate is an economic-model consequence, not proof of a truer price.
- 28 focused tests passed including seven new directly targeted tests: issuance path convergence, direct-versus-reverse DCF equality, monotonic discount, exact cash compensation decomposition, actual-model application, no positive-issuance double count, and mature-margin source gate rejection. Existing historical tests are preserved.
- Shared native bundle regenerated from the identical TypeScript. Repeat synchronization found no changed modules. Native calculator parity does not establish installation, Xcode or device validation.

### Matched independent benchmark outcome

The complete final replay exactly reproduced the prior report's baseline on matched published pairs. Median absolute percentage gaps to each company's eligible multi-site median, not future valuation error:

| Cohort | Pairs | R87.0 median gap | R87.1 median gap | Change (percentage points) |
|---|---:|---:|---:|---:|
| Six distinct publishers, matching quote across dates | 30 | 21.30% | 14.90% | −6.40 |
| At least three, matching quote and same date | 101 | 21.52% | 21.92% | +0.40 |
| At least three, all eligible date/price combinations | 207 | 18.78% | 19.02% | +0.24 |
| At least four, price matched across dates | 188 | 18.85% | 20.92% | +2.07 |

The six-publisher panel therefore improves materially, but the stricter same-day and broader panels become somewhat wider. In the same-day cohort the cash-compensation changes frequently move already below-reference estimates lower, while decay of unusually high issuance often increases estimates toward references. The sources have different capital, compensation, discount and terminal-growth definitions. Some estimates are from distinct dates even when quote values match. No alternative coefficient was selected by trying to shrink these observed deviations; the economics and source gates determine all model changes.

### Remaining improvements/limitations

A full, reconciled FCFE or FCFF model requires explicit signed financing cash flows, lease principal, comprehensive working capital, taxes, ROIC/ROE and risk-free/market-risk data with dated currency and attribution. The raw provider offers some of these categories, but the existing generalized Research schema and consistent period sources do not expose enough reconciled information. We intentionally did not insert inferred net borrowing, arbitrary industry risk rates or supposed capital-efficiency corrections in this release. This keeps the improvement economically explainable and falsifiable.

Cross-site agreement is not prediction accuracy, and no single source's model is the target. A six-publisher median can improve while a same-date three-plus-publisher median worsens because the cohort and reference set differ. The release-wide comparison report supplies the actual matched metrics; these differences must be disclosed, not hidden. No coefficient was re-selected against those medians.

## Reproduce

From the web directory in Node 24 after installing dependencies:

```sh
node --experimental-strip-types --test tests/r871-economic-cash.test.mjs tests/r863-fiscal-shares.test.mjs tests/r868-valuation-checks.test.mjs tests/r869-atlas.test.mjs tests/r867-fundamentals.test.mjs
node scripts/sync-ios-r87-finance.mjs ../ios
node --experimental-strip-types verification/r87/check-finance.mjs /private/R87.0/Auryn/Calculations.js ../ios/Auryn/Calculations.js /private/research-map.json
```

The baseline calculator is the original trusted R87.0 bundle; supply the authorized licensed private inputs. The replay script prints aggregate verification only. Do not deploy or distribute private raw inputs.
