# AURYN Web and PWA · R76

Private source review · December 24, 2026

[Open the offline comparison](screens.html) and select a view. Use Previous and Current to change releases. The gallery includes 50 views with 95 current images and 60 matching R74 captures. Open an image to inspect the original at full resolution. The screenshots use local previews. Chart data, dates, prices, alerts, companies and events illustrate the layouts. Example Industries, the populated calendar and the manager directory use separate illustrative inputs.

## AURYN colors

The three diamonds in the original [AURYN icon](../../public/icon.svg) supply the colors for this revision. The ink colors below sit on light surfaces. Dark mode has lighter equivalents.

| Diamond | Original | Light-mode text | Meaning |
| --- | --- | --- | --- |
| Violet | `#8074E8` | `#5946B2` | Current page, actions and analyst consensus |
| Teal | `#58AAA2` | `#116D72` | Context, supporting evidence and the Pace icon |
| Gold | `#EFB35E` | `#995A14` | Active Pace marker and key observations |

Market gains and losses retain their signs and separate positive and negative colors. The chart uses blue for observed prices. Color contrast tests cover the primary text and navigation pairs in both themes.

## Where to look


| View | Change |
| --- | --- |
| [Stock overview](screens.html#app) | The entry decision and business context lead the Pace panel. The active diamond identifies the technical zone. A provisional zone can coexist with a decision to review the business. The split layout aligns the chart with the decision and cases on desktop. |
| [Pace](screens.html#tab-Pace) | The gauge separates the current and completed observations. The panel distinguishes a new purchase from an existing holding. Switching to weekly conditions leaves the monthly decision intact. |
| [Price range replay](screens.html#exampleOverview) | The full-width bar uses closing prices. The diamond shows the last close relative to the low and high. The distance from the high is printed separately. |
| [Forecasts](screens.html#exampleForecasts) and [Valuation](screens.html#exampleValuation) | Chart colors, column sizes and labels distinguish analyst targets from fair value. The same dated range supplies all three analyst cases. |
| [Today](screens.html#today) and [Portfolio](screens.html#portfolio) | A sunrise illustrates the daily briefing. The portfolio value uses layers of translucent diamonds. [Dark mode](screens.html#todayNight) keeps the same visual cues. |
| [Lead story](screens.html#newsFeed) and [alerts](screens.html#notice) | A publisher headline, AURYN context, and an expandable nine-item inbox use illustrative events in a separate test copy. The context moves beneath the headline on narrow displays. |
| [Calendar](screens.html#earningsSample) and [Super Investors](screens.html#managerSample) | Dates group rows by report. Search, manager shortcuts and filing views sit directly beside the content. These captures use synthetic rows. |
| [Public home](screens.html#home) and [Explore](screens.html#menu) | A five-stage guide lets visitors compare zones. The menu closes after pointer exit or Escape. Escape returns focus to its trigger. |
| [Navigation](screens.html#hover) | The Ask AURYN label stays white on hover. Charts and Options have coordinated active and hover states. |

## Verification

- The [test summary](test-summary.txt) covers 3,184 passing tests with no failures, skips or cancellations. After the last Today layout edits, [110 focused tests](focused-tests.txt) passed. Standalone lint, formatting, type checking and the offline data audit passed.
- The [production build](build.txt) and [compiled API tests](api-checks.txt) used local test services. Next printed a warning about ESLint plugin detection. The separate lint task passed with zero warnings.
- The [browser log](browser-checks.json) contains 138 combinations of screen state and width across 69 states. No page-width overflow or uncaught page exceptions were recorded. 10 rows show expected offline account or access limitations. The first local server stopped during the route checks. All interrupted routes were revisited in a new session. The log retains the completed run per screen and size. Authentication and private data require a configured server. The populated examples exercise rendering independently.
- [Interaction checks](interaction-checks.json) cover pointer behavior, keyboard dismissal, all five guide stages, the research tabs, the Pace time selector and closing range geometry. The Overview layout was measured at widths from 320 through 1,600 pixels. At 901, 1,024, 1,280, 1,440 and 1,600 pixels the chart and summary edges aligned. At narrower widths they stack. Local Chromium captures and visual inspection do not cover native iOS, physical devices or every browser.
- The replay uses a $12.65 closing price within $11.54 to $67.84. The close is 1.97% of the way up the range and 81.4% below the high. The chart history and dates are illustrative. Overview, Forecasts and Valuation showed the supplied $20.00, $48.15 and $80.00 analyst targets. The target cohort of 21 and recommendation count of 22 are separate fields. The test copy has no role in production data.

## What the checks establish

The [archive replay](archive-50.json) checks internal arithmetic on 50 saved December 23 summaries. Price changes, analyst comparisons, reference closes, cash flow, chronology and identity passed for all 50. Only 26 summaries included an Atlas triple. All 26 were ordered and matched their saved displays. Only 48 supported a Pace comparison. SOFI, IREN, NBIS and FPS lacked saved Atlas triples in this archive. FOS is a separate symbol outside this archive.

The [offline samples](sample-coverage.json) supplied four Atlas cases among six stocks. IREN and ASTS lacked qualifying estimates in those samples. Where data are incomplete, the app keeps a manual price illustration separate from modeled value and analyst targets. The preserved R74 [held-out comparison](pace-reference.json) agreed on 205 of 223 cases and differed on 18. This measures agreement with a reference policy. Predictive performance and live coverage remain unverified.

This revision keeps the R74 financial methods and existing server connectors. See the [change list](changes.tsv) and [model notes](../r74/model-notes.md). Production, staging, account data and the native app are unchanged. The ZIP contains no provider credentials. Use the main [README](../../README.md) for setup and optional live tests.
