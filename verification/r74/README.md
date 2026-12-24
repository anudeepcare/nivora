# R74 verification · 24 December 2026

**Scope** — Private web and PWA source, based on the R73 private backup. [Open the local gallery](screens.html) for 35 screen comparisons. The UI and test data in that gallery run locally. No deployment, account mutation, new subscription or native build was performed.

## What changed

- A collapsible desktop sidebar gives direct access to the research tools. Mobile provides bottom navigation and visible stock sections. The workspace includes a stock-specific Ask AURYN entry point. Public navigation and the sign-in panels use revised alignment and spacing.
- Overview brings Pace forward. Valuation and Overview use the same scenario selection. Forecasts puts analyst coverage near the top. The 52-week label depends on the available history. The stock charts use fewer date labels in tight spaces.
- Portfolio distinguishes current quantities priced through history from actual account history. Account history requires a connected ledger. Sample holdings no longer initiate that authenticated read. The holdings table, tools, allocation layout and loading state were revised.
- Research adds direct library views, weighted portfolio heatmap controls, calendar estimates and quicker navigation to managers and filing types. The [change inventory](changes.tsv) distinguishes formatting from application, test and configuration edits. Shared layout changes also affect pages whose own content did not change.

## Results

| Check | Result |
|---|---|
| [Automated tests](test-summary.txt) | 3,177 passed, 0 failed and 0 skipped. |
| [Production build](build.txt) | 80 static pages generated. Next reported its ESLint plugin detection warning. Standalone lint, type checking, formatting and the offline audit passed. |
| [Compiled API tests](api-checks.txt) | Passed using controlled transports, including 22 market integration checks. Production traces excluded development fixtures. |
| [Browser review](browser-checks.json) | 110 final captures or state checks across 56 distinct views and states. No recorded uncaught page exceptions or page-width overflow. Ten entries show a sign-in or connected-account limitation. |
| [Historical arithmetic](archive-50.json) | 50 of 50 matched for quote changes, analyst comparisons, reference closes and free cash flow. All 26 archived Atlas triples were ordered and agreed with their saved displays. Only 48 records contained a Pace comparison. |
| [Sample coverage](sample-coverage.json) | Six local samples. Four with Atlas values. IREN and ASTS have no qualifying model or analyst range in this dataset. The interactive illustration is excluded from coverage. |
| [Pace agreement](pace-reference.json) | 205 of 223 held-out reference cases agreed. Eighteen differed. This test cannot measure future returns. |

## Reproduction and boundaries

Use the commands in the [root guide](../../README.md). [The model notes](model-notes.md) explain inputs, alternate scenarios, assumptions and guardrails. Synthetic response tests exercised SOFI, IREN, NBIS, FPS and FOS. FPS and FOS have separate identity checks. A live instrument with no matching data may still lack a defensible value.

The Chromium checks used 1,440 and 390 CSS pixel windows, with additional checks at 820. I reviewed selected screenshots and used browser automation to navigate all nine research sections, change the illustrative move, toggle the theme and sidebar, search, open Ask, switch heatmap weights, inspect portfolio balances and filter the calendar. Some early local runs stopped during compilation. The saved results include successful reruns, including the corrected portfolio page. The screen size checks measure document overflow. They cannot prove every label fits every device.

The normal preview intentionally requires an account for market-wide earnings and manager data. Separate test copies supplied local rows for calendar and manager layouts and a fictitious company for the target scenario. The test transport returned $35, $55 and $70 for Example Industries. Overview, Valuation and Forecasts displayed the same values. This sample company and the extra mock rows are absent from the release app.

Updated tests reflect the simplified navigation, explicit scenario sources, stricter data preconditions and removal of duplicated content. The feed test now counts only the current request’s earnings and splits calls. Prior forecast requests used the same calendar path prefix. New checks cover date and split rejection, matching target cohorts and preview ledger isolation.

No live access keys were available in the local test environment. Current 50-stock coverage, real authentication, live AI responses, billing transactions, notification delivery, connected portfolio data, native iOS and real-device behavior remain unverified. This package does not certify investment accuracy or exact agreement with another product.
