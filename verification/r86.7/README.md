# AURYN R86.7 · Private release review

December 25, 2026 · Web and PWA 1.1.0-rc.2 · iOS 0.22.0 (55)

**Internal testing only.** No deployment, App Store upload, customer data migration or charge was made. Pair these clients with the matching API. The checks below cover saved market data and local requests. Restrict the comparison report and test materials to internal use.

## What changed

- The latest diluted quarterly EPS appears separately from provider earnings and consensus. AURYN checks issuer identity, reporting dates, currency, overlapping periods, share basis and conflicting evidence. Uncertain comparisons suppress beat or miss figures. The historical multiple keeps a consistent provider series. This protects against comparing adjusted estimates to reported earnings. Other provider feeds may still use their own accounting basis.
- If multiple estimates conflict and dated sales forecasts are usable, Atlas limits the base earnings multiple using a growth scenario. A simultaneous large increase in earnings and an optimistic multiple can count growth twice. The guard considers the trailing diluted result, the forecast and the discounted sales path. It keeps the higher-growth case visible. A loss on the diluted series combined with positive provider earnings and weak cash flow receives extra scrutiny.
- For unusually high or low investment spending, Atlas considers 3–5 consecutive, cash-positive years in the same currency. The current spending share must be outside both the previous range and the 1.5 IQR fences. Cash margins can move gradually toward the nearer historical quartile within the spending difference, starting at the actual margin in year one. A flat-margin comparison flags changes above 10%. The R86.6 limit on the influence of cash flow remains in force.
- The sales model counts dilution from the share count date and discounts from the valuation date. A single quarter accounting for more than half of trailing earnings now triggers a warning. Assumptions can be wrong for cyclical companies or a permanent shift in investment needs.
- The insights grid keeps short results visible and moves explanations to information controls. Search, Tools and Guides remain available. Native Company Reports asks for a company when the current session has no valid selection.

## What the checks establish

| Check | Result |
| --- | --- |
| Web suite | 3,369 tests passed, zero failed or skipped. Production build and local API suite passed. |
| PWA | Chromium upgraded from R86.6. Four shortcuts, matching manifests and offline fallback passed on loopback. |
| Stock coverage | 664 saved US stock records from the Dec 24 review, including 64 portfolio-linked symbols and 600 others. This is a snapshot of available records. |
| Technical calculations | [10,612 checks](indicators.json) across 16 measures matched separate calculations within floating point tolerance. No web versus bundled JavaScript differences. Twelve readings had insufficient history. |
| Earnings | 483 of 664 had enough evidence for separate quarterly EPS, including 16 fourth quarters. 181 were held back. All 24 issuer samples, including the 20 flagged stocks, agreed to the cent. The provider differed in 22 and 23 comparisons were paused. The 24 are a targeted sample. |
| Valuation | [664 originals and 664 renamed records](shocks-final.json) matched the bundled iOS JavaScript. Of 506 numeric estimates, 500 were publishable. 1,836 cash flow changes across 306 dual-model records caused no reversed value movements or publication changes. |
| Cross-platform decisions | [All 1,328 comparisons](all-gates.json) matched across web and the bundled calculator under Node. Each of the 664 stocks was evaluated both as an existing holding and as a potential purchase. 696 decisions had high sensitivity and 12 withheld the valuation. |
| Decision safety | [40 checks on the original 20 gaps](gates-final.json) tested owners and prospective owners. All 40 were high sensitivity. In each case valuation was unassessed for entry. A separate Pace action may still be visible. |

Additional shared-model checks covered 418 cases with zero failures. In 48 simulated options transitions the shared web and native calculations agreed. The iOS project and resources had static checks and the Swift sources passed syntax parsing. These checks run outside Xcode and do not exercise SwiftUI or prove the build can be signed.

## How to interpret the differences

For the private comparison, the absolute percentage gap is 100 times the absolute difference divided by the positive reference. The reference is the median of qualifying peer estimates, excluding Footnte and AURYN. A comparison to Footnte alone uses Footnte as the reference. Values and publication status are counted separately to avoid improving a score by withholding a result.

On the fixed 170-stock group with four or more matching peers plus Footnte, the median gap changed from 21.32% to 21.31% and the mean from 26.96% to 25.02%. Three of 20 gaps above 50% crossed below that threshold. The other 17 remain flagged. There were no new gaps above 50% in this group. Of the 170 numeric pairs, 169 were publishable in both versions.

For the 40 stocks with five or more matching peers plus Footnte, the prior R86.6 cash flow change moved eight estimates. Three moved closer to peers, five moved farther away and the two middle observations changed. The median rose from 17.11% to 18.06%. In R86.7, three moved closer and two moved farther away. The middle observations stayed the same, leaving the median at 18.06%. The mean fell from 22.08% to 21.47%.

The direct Footnte comparison on 207 numeric pairs widened from 35.59% to 35.66%. Peer models can differ in date, method and assumptions or share inputs. The review set informed development. This measures agreement only. It cannot establish predictive accuracy or market superiority. No peer estimates or security-specific overrides enter the model.

## Local reproduction

Use Node 24 and the matching trusted native source. Install dependencies from the lock file. Run the API tests only on an isolated local server using test settings. The sample paths below expect the native project alongside the web project. Supply locally authorized JSON maps of symbol to Research for the aggregate checks. Private holdings, raw provider packets and account credentials are excluded.

```sh
npm ci
node --experimental-strip-types --test --test-concurrency=5 tests/*.test.mjs
npm run build
node --experimental-strip-types verification/r86.7/check-indicators.mjs ../ios/Auryn/Calculations.js research.json
node --experimental-strip-types verification/r86.6/check-shocks.mjs ../ios/Auryn/Calculations.js research.json
node --experimental-strip-types verification/r86.6/decision-gates.mjs ../ios/Auryn/Calculations.js research.json
```

## Before a customer launch

1. Confirm written display and redistribution rights for each price, financial statement, chart, news and estimate field in each channel. Disable uncovered fields. Keep the external comparison private.
2. Test production-equivalent provider responses using an isolated account. Validate dates, adjusted versus diluted earnings, splits, trading sessions, delayed quotes, rate limits, missing responses, stale caches and recovery. Check the next full market session separately from closed-market behavior.
3. Confirm data isolation, login and logout, account deletion, payment entitlements, webhooks, notification delivery and rollback in the target environment. The local tests use fixtures or simulated services. Both native schemes can reach live accounts. Check the server before any changes.
4. On macOS run the included VERIFY.command in the native project, then test real iPhone and iPad builds. Verify accessibility, touch targets, the company chooser, chart layout, notifications and deep links. Confirm signing and release review separately.
5. Keep low-confidence signals labeled. Review any marketing or investment claims before publication. Monitor missing data and contradictory results after deployment.
