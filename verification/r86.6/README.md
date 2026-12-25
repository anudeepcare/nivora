# AURYN R86.6 · Atlas checks

Private source candidate for web, installed PWA and the matching API for iOS 0.22.0 build 54. December 25, 2026. No hosted deployment, brokerage actions or live account changes. Use this web bundle with the new native source. The private comparison report is separate from the source archives.

## Cash flow and earnings

Previously, the base used only earnings once cash and earnings differed by more than 2.5 times. This allowed a lower cash estimate to increase the combined result. Now both qualifying estimates remain visible. With E as earnings and C as cash, the rule for each scenario is

    blended value = (E + min(1.6 × E, max(0.4 × E, C))) / 2

At the old lower cutoff, the arithmetic mean was already 70% of E. The new policy uses the same 30% maximum movement on either side of E. This is a policy choice, with no claim of statistical optimality. At a bound the combined result can be flat. The result cannot decrease as either positive input increases with the other held fixed. A single method is unchanged by this combination rule. Methods must still meet their original eligibility tests. A loss of eligibility can change the method, a separate risk outside the positive-input check.

The same calculation runs for each of the 9%, 10% and 11% sensitivities. The raw methods and their input assumptions remain available. Cash conversion during large investment cycles can diverge from earnings for years. The blend can move materially below an earnings-only figure. The six-site and same-day comparisons both worsened.

## Evidence quality

When available, compare provider history estimates with the corresponding quarterly consensus range for each of four quarters before the reference date. Require the same reporting currency and a unique observation on both sides. Allow half a cent of rounding. Two or more outside estimates, or one with the actual also outside the same end of the range, trigger review. A miss alone does not prove a basis error. An estimate revision may also explain a difference. No analyst estimate is substituted for a reported result. A sign conflict or a more than 2.5-fold difference between comparable positive trailing EPS series also triggers review.

When the history check flags a conflict or the matched diluted series is nonpositive, a qualifying operating company can receive an additional check on the fitted P/E. The nearest forecast must match one of two comparable fiscal years with complete revenue ranges. Take the larger of observed sales growth and the next high divided by the earlier low minus one. Bound this growth assumption to 3–25%. At the fiscal year end, start with one unit of EPS and assume 100% payout. Hold growth for five years, then move it linearly to 3% over five years. Discount all ten payouts and the growing perpetuity at 9%. This is an intentionally generous model assumption. Growth generally requires reinvestment. The resulting multiple can lower base P/E, with the bear at most the base. Keep the bull unchanged. Keep this check fixed across discount sensitivities. It affects 17 of 664 raw results. It cannot verify an earnings figure.

Overlapping annual forecasts or a short transition year, extreme trailing cash margins and incompatible earnings can disable valuation confirmation. The sales decline stress remains separate. With other outlooks, a positive historical margin test holds the modeled growth, dilution and discount rate fixed. It checks both the cash estimate and the combined estimate. The FedEx fiscal calendar remains unresolved. Six of seven manually audited quarterly provider EPS observations differed from both issuer diluted figures. Source documents and the discrepancy table are in the accompanying report. Resolving the historical feed requires a documented, compatible earnings basis.

Background reading includes [NYU on P/E and growth](https://pages.stern.nyu.edu/adamodar/New_Home_Page/lectures/pe.html) and [CFA Institute on dividend valuation](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/discounted-dividend-valuation). The numerical thresholds and decisions in this release are AURYN assumptions.

## December 24 data and limitations

The saved evidence contains 64 portfolio equities plus 600 other stocks. The source ZIP omits the private evidence. The 207-company external comparison includes ten providers in total. The main benchmark uses matching closing prices to within half a cent and the median of at least four other positive fair values per issuer, excluding both Footnte and Atlas from the median. Site totals include Footnte. A matching close can accompany a different model date. The original cohort includes the raw value of any newly withheld case in its aggregate, so an exclusion cannot improve the score. Subsets overlap.

| Group | Stocks | R86.5 median absolute gap | R86.6 | Above 50% before → after |
|---|---:|---:|---:|---:|
| Five or more sites | 170 | 23.97% | 21.32% | 31 → 20 |
| Six or more sites | 40 | 17.11% | 18.06% | 2 → 2 |
| Same date and price, at least three other peers | 47 | 18.89% | 23.52% | 6 → 6 |
| Mixed dates, all ten eligible | 205 | 22.80% | 19.25% | 35 → 25 |
| Direct gap to Footnte, raw estimates | 207 | 35.59% | 35.59% | 60 → 60 |

Among the 169 cases still published in both versions in the main comparison, ten gaps fell to 50% or less. Twenty remained over 50% and no new ones crossed above it. TSLA moved outside the publication guard. Its suppressed output is counted only in the aggregates. The sample informed the model changes. The results show agreement with other estimates on the same data and cannot establish predictive accuracy. Outside estimates never enter the shipping valuation code.

## Reproducible checks

Run these commands at the root of the web project with Node 24. Use a trusted native bundle and one or more non-overlapping JSON maps of ticker to Research. The second command can accept an optional final argument of the form `--only=ABC,XYZ`.

```sh
node --experimental-strip-types verification/r86.6/check-shocks.mjs ../ios/Auryn/Calculations.js research.json
node --experimental-strip-types verification/r86.6/decision-gates.mjs ../ios/Auryn/Calculations.js research.json
node --experimental-strip-types --test tests/r866-robustness.test.mjs tests/r865-guards.test.mjs tests/r861-accelerated-cash.test.mjs
```

- [Before](shocks-before.json) and [after](shocks-after.json) include 306 companies with both methods. The prior run intentionally fails the new monotonicity assertion. The revised run produced zero reversed changes across 1,836 raw cash perturbations, down from 54 in 30 companies. Six newly suppressed scenarios were in the raw checks only. The other 1,830 published comparisons also passed.
- All 664 identifier swaps kept the model invariant. The web and bundled iOS JavaScript agreed under Node for 664 original, 664 renamed and 1,836 changed records. Of 507 raw Atlas cases, 500 were published, with 329 high-sensitivity warnings. The rest of the 664 use a fallback or have insufficient data. Compared with R86.5, 64 additional companies received a high-sensitivity status.
- [Decision checks](decision-gates.json) cover each of the 20 remaining large gaps as a new position and a holding. All 40 had unassessed valuation for entry. There were 17 Hold, 8 Wait, 9 Watch and 6 Review outcomes. A high-sensitivity estimate cannot independently qualify an entry.
- Four historical assertions that assumed an unbounded average or a hard method switch were updated for the new policy. Boundary and ordering checks cover the change. The release-note date test checks the app manifest.
- Native sources, project references, resource files and shared JavaScript were checked here. Swift syntax was checked with a parser. Apple tooling was unavailable for compilation, signing, simulator testing or device testing.
