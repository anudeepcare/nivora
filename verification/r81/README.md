# AURYN R81 · Private Web and PWA review

**December 24, 2026** · [Screen comparison and stock audit](screens.html) · [Route checks](routes.csv) · [Changed source files](changes.tsv)

The ZIP uses the application root directly. The starting file was AURYN-R80.zip with SHA-256 `84a20ecb6ff26214a5eed1f1e9a6f0c5ef0248768234ce5e0d172f6409c51c3b`. All builds and browser sessions stayed on local loopback. No push, deployment, external preview or change to an existing account. Native iOS was outside this Web and PWA release.

## Start with the screen comparison

Select **Compare** at 402 px. In R80 the repeated company block pushes metrics below the fold. R81 puts the quote, date and reference choice in the column heading. Values and relative bars line up across companies. Then try these views.

- **Holdings and Filters** · Switch between 320, 402 and 820 px. Positions keep share counts and money together. Search, Pace, ordering and quote refresh have independent slots. Use the sortable ledger at larger sizes. Allocation shows the selected dollar amount in the center.
- **Research** · The selected tab stays visible when scrolling between the nine sections. The side arrows move the strip without changing the page. The main selection uses the purple and teal brand colors. Lighter fills identify secondary controls. Compare the rotated views, dark mode and single search focus indicator.
- **Overview and Valuation** · The single closing range and shared valuation verdict carry over from R80. Check the expanded quote, Atlas information and analyst example. An analyst range alone cannot trigger an Atlas verdict.
- **Financials and Forecasts** · The period selector applies across the statement views. Sticky labels, aligned numbers, magnitude bars and dashes distinguish missing observations from zero. The ledger now selects the same preferred filing currency and accounting basis as Overview when multiple records share a period end.
- **Watchlist, Screener and Explore** · Look for the breadth bar, signed moves, sortable loaded stock and ETF results, dated calendar filters, manager weights and heatmap observations. Sorting applies to the returned sample. A dated observation and a missing value remain distinct.

The gallery contains 162 R81 captures across 64 views, with 110 paired R80 images. Some views show unchanged controls for context. The local demo and disposable fixture runs use illustrative values, including deliberately repeated company figures. Never use them as quotes. The separate stock table uses the archive described below.

## Local assessment

| Area | Score | Evidence and remaining limits |
| --- | ---: | --- |
| Web UX | 8.8/10 | Clearer hierarchy and comparisons. Dense multi-period grids still require horizontal movement on phones. |
| PWA UX | 8.6/10 | Narrow cards, selection, safe areas, rotation, search, theme and update flows reviewed in Chromium. Physical iPhone Safari, installed WebKit, accessibility text scaling and real keyboard behavior remain open. |
| Tested functionality | 8.6/10 | Strong local coverage for browsing, calculations and sorting. Live accounts, broker sync, provider refresh, notifications, actual billing and production authentication remain unverified. |
| Live financial accuracy | Unrated | A 9.5/10 target needs current matched source observations and a defined benchmark. The reported starting score of 7.8 has no reproducible scoring protocol in this package. |

These are qualitative assessments of the tested paths. Neither an automated pass count nor the share of companies with valuations measures prediction accuracy.

## Financial evidence

The approved provider credentials were unavailable to the local runtime. No paid live requests ran. The [50 rows](stocks.json) are saved December 23 observations from the R80 archive. They contain summaries, including a single analyst target for each company. There is insufficient history here to independently regenerate the model, check all analyst bounds, validate future returns or establish current feed agreement.

| Test | Passed / applicable | Interpretation |
| --- | ---: | --- |
| Quote change, analyst return, settled reference, free cash flow | 50/50 each | Uses each measure's own inputs. Daily tolerance 0.0051 percentage points, cash flow tolerance one reported unit. |
| Atlas ordering, amounts and implied upside | 26/26 | 24 have no stored model range, including IREN, NBIS, FPS and SOFI. FOS is separate and absent from the 50. |
| Scenario heading and strip rendering | 50/50 | The actual components were isolated and given saved cases or a missing-range state. This does not exercise every fallback in a live company page. |
| Pace level within P0–P4 | 49/49 | FPS has no level. The bounds check cannot validate the strategy. |
| Pace comparison arithmetic | 48/48 | FPS and CRWV lack comparison inputs. |
| Different reporting and quote currencies | 2/2 | The saved observations for SAP and BABA withheld incompatible results. |

**Two discrepancies remain open.** NFLX has a quote prior of $63.20 and a settled reference of $63.22. META has a snapshot target of $840.8834 and a consensus of $841.3071. Both need matching observation times and source records before choosing an authoritative value. Both remain visible in the audit.

The [offline sample check](sample-checks.json) separately ran the decision and case selection on six local companies. Four had Atlas values. IREN and ASTS had insufficient inputs in this sample. A separate populated screen exercise verified the analyst-band fallback. No values were invented to raise coverage.

## Verification

- The production build, 3,208 automated tests, type check, lint, formatting, offline data audit, built API checks and 107 production file traces passed. The Next.js build warned that its ESLint plugin was undetected. The standalone lint command passed. [Summary](test-summary.txt) and [built API results](api-checks.txt).
- The [route matrix](routes.csv) covers the 30 registered pages, root, three instrument routes, four tool views, one populated comparison and one expected 404. Chromium exercised 320, 402, 820 and 1440 CSS px. Private pages used local preview paths. Automated checks inspected page width, visible headings, selected text bounds and page exceptions. These checks cannot catch every overlap or semantic duplicate. [Handler inventory](handlers.csv) lists all 97 source handlers, including 94 API routes. The inventory records source methods only.
- [Mobile checks](mobile-checks.txt) cover mobile and desktop ordering, dialogs, the range, keyboard focus, tab movement and all nine research sections. [Populated interactions](interactions.json) include synthetic ownership and analyst cases. [Screener checks](screener-checks.txt) used 32 synthetic rows per universe. Financial, holder and external-market examples used disposable test inputs. Those overrides were excluded from the app source.
- The [PWA exercise](worker-checks.txt) served the R80 service worker first against a local production build. The browser showed the update prompt, accepted it and confirmed the R81 release identifier. Explore toggled on tap. Offline navigation showed the fallback. This test concerns the worker transition and fallback page. Private live data is not accessible offline.
- Visual review sampled captures from Playwright runs. Dedicated landscape tests used 52 px side insets, and phone tests used 59 px top and 34 px bottom insets. No physical device, real-money action or deployment was involved.

For reproduction, see the [project README](../../README.md). With the local preview running and Playwright Chromium available, use `node verification/r81/mobile-smoke.mjs 3000`. Alternatively, pass an existing Playwright Chromium browser and the numeric local port to the exported `verify` function. The ZIP excludes credentials, dependencies, generated build folders and live session storage.
