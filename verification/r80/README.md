# AURYN R80 · Research and mobile checks

24 December 2026 · Private local build

Open [the screen review](screens.html) with the adjacent image folders intact. Compare R79 and R80 at the same width. The review contains 97 current captures across 48 views and 85 earlier captures. The sample data is illustrative. Some screenshots use different sample companies to exercise different data availability. Use the company and date shown on each screen when comparing values.

## What to look for

- **Expanded quote** shows a single closing range. The arrow reveals extra figures such as market cap and relative volume. The diamond and percentage use the same last completed daily close. An after-hours price can differ from this reference.
- **Ownership** puts the report date, coverage count, holder names and percentages ahead of explanations. The sample opens with six of seven holders. Expand the list for the seventh. The information button gives the reporting basis and distinguishes the filing period from retrieval time.
- **Overview and Valuation** use one display rule for scenario source and assessment. A qualifying Atlas assessment appears beside its three values on both screens. Analyst targets and price illustrations retain their own labels. Neither creates an Atlas verdict.
- **Research navigation** is separated from the stock quote. The current page has a stronger fill than the filters within the page. Methods, definitions and caveats are available from information buttons. Important dates, provisional states, missing data and reference prices stay visible.
- **Portfolio** has separate mobile areas for position metrics, a quote, Pace and purchase actions. Use the Holdings size selector to inspect 13 widths from 320 to 1440 pixels.

## Checks run

| Check | Result |
| --- | --- |
| Node test suite | 3,200 passed, zero skipped or failed |
| Formatting, lint, TypeScript, offline data audit | Passed |
| Clean production build and API checks | Passed. Checked 107 production file traces for preview fixture isolation. |
| Source comparison | Application, components, library, public assets, tests and scripts matched the clean build inputs byte for byte. |
| Stock preview with the packaged fixtures | Passed. Checked both purchase dialogs, one range before and after expansion, focus return, all nine research sections, and matching Atlas source and verdict at 320 and 402 px. |
| Additional local fixtures | Tested a large position, seven holders, a complete analyst range without an Atlas verdict and quote details. See [interactions](interactions.json) and [browser results](browser-checks.json). |
| Installed update simulation | Started under the R79 worker, accepted the update, verified the R80 marker, toggled Explore and loaded the offline fallback. See [worker results](worker-checks.txt). |
| Offline review | Checked previous, current, comparison and navigation at 320, 390 and 1440 px. All 182 images decoded. |

The supplementary browser results include repeated views at the same width. The review uses one image per view and width. A broad test selector initially matched hidden Notes and a second selector matched the inactive Overview header. The reruns targeted the Ownership controls and visible assessment. The Free float interaction and the packaged preview test passed. The extra holders and quote examples were injected into a separate local copy for testing only.

## Data coverage

The [archived sample](archived-checks.json) passed identity, daily move, chronology, analyst change, reference close and cash-flow checks for 50 records. The 26 eligible Atlas comparisons passed ordering and display consistency. The 48 applicable Pace comparisons passed. These are checks on previously recorded inputs. They do not establish today's coverage or future predictive accuracy.

The [bundled sample](sample-checks.json) produced Atlas values for MSFT, AAPL, NVDA and APP. IREN and ASTS lacked the required inputs in that sample. The valuation formulas and eligibility rules were retained. No missing target or fair value was filled with an invented estimate.

## Scope and reproduction

The browser runs used local Chromium with touch, simulated standalone mode and safe-area insets. Physical iPhone Safari, authenticated portfolios, live data feeds and real payments were outside this run. Nothing was deployed.

See the [root README](../../README.md) for the local server and command list. With the preview server running, a local Playwright installation and its Chromium browser available, run `node verification/r80/mobile-smoke.mjs 3000` from the project root. The same test exports `verify(browser, port)` for an existing Playwright browser.

[Changed source and test files](changes.tsv) · [Package checksums](../../R80-SHA256.txt)
