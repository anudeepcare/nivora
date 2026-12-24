# AURYN Web and PWA · R77

Private review · 24 December 2026

Open the [interactive gallery](screens.html) to switch between R76 and R77. Choose a screen or press the left and right arrow keys. Click a screenshot to view it at its original size. The gallery has 50 views, 95 new captures and 95 corresponding R76 captures. Prices, dates, companies, news, alerts and all other data in the images are examples.

## What changed

- [Today](screens.html#newsFeed) pairs the daily briefing with an illustrated purple sunrise. The mountains and reflected light move into the available width beside the title. The reading column stays white in light mode. [Dark mode](screens.html#newsDark) uses a plum background and lavender highlights.
- [Research overview](screens.html#app) uses a violet price line and a lighter fill. The [Pace panel](screens.html#tab-Pace) distinguishes the business decision from the current technical stage. A gold marker identifies that stage. [Weekly conditions](screens.html#weekly) remain separate from the monthly decision.
- [Forecasts](screens.html#exampleForecasts) distinguish the observed price from the analyst mean by color and line style. [Valuation](screens.html#exampleValuation) retains separate labels for model results, analyst targets and personal scenarios.
- [Portfolio](screens.html#portfolio) uses a dark violet value summary, stacked diamonds and matching portfolio curves. Teal identifies SPY and amber identifies QQQ in comparisons.
- [Public home](screens.html#home), [Explore](screens.html#menu), sign-in, [calendar](screens.html#earningsSample) and [Super Investors](screens.html#managerSample) use the same action colors as the workspace.

See the [changed source list](changes.tsv) and [theme definitions](../../app/core/signature.css). The logo colors remain unchanged. White labels sit on a gradient from `#5331B7` to `#7043DB`. Price lines use `#6542D5` in light mode and `#C0A5FF` in dark mode. The news and portfolio headers use violet surfaces with separate illustrations.

## Checks and limits

- The [full test run](test-summary.txt) passed 3,185 tests. The [focused checks](focused-tests.txt) passed 33 tests. These counts overlap. The offline data audit, formatting, lint and type checks passed.
- The [production build](build.txt) and [API checks](api-checks.txt) ran locally. The build warned about detecting Next's ESLint plugin. The separate lint command completed with zero warnings. The preview fixtures are excluded from production routes.
- The [Chromium log](browser-checks.json) contains 159 width and state combinations covering 79 states. No uncaught page exceptions or horizontal page overflow were recorded in the final checks. 10 entries reflect offline sign-in, registration, subscription or account restrictions. The populated manager, news, alerts, calendar and example company screens use separately staged synthetic inputs. The first development server stopped during compilation. Checks were repeated on a local server. [Interaction checks](interaction-checks.json) include keyboard dismissal, hover, public guide, research tabs, Pace time selection and range layout. Browser checks and visual inspection were local. Physical devices, real authentication, user account changes and live market connections were outside this verification.
- The [archived audit](archive-50.json) verified internal consistency for 50 saved records. Only 26 records contained an Atlas triple. All 26 matched the recorded display and were ordered. SOFI, IREN, NBIS and FPS lacked Atlas triples in this archive. FOS was outside this set. The [offline sample](sample-coverage.json) has four Atlas results across six stocks. These checks establish neither live coverage nor forecast accuracy.

This release changes presentation only. Financial methods, data connections, production, staging and the native iOS app remain unchanged. See [setup instructions](../../README.md) and the [financial methods](../r74/model-notes.md).
