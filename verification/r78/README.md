# AURYN Web and PWA · R78

Private review · 24 December 2026

Open the [interactive gallery](screens.html) in a browser. Choose a screen, set the width and switch between R77 and R78. Use the arrow keys to move through the gallery. Select a screenshot to view it at full size. The gallery contains 66 views and 115 current screenshots. All portfolio and market examples are illustrative.

## Navigation and search

- Hover over [Following](screens.html#followingHover) and [All companies](screens.html#companiesHover) in the local app. Both now use a pale violet to seafoam gradient. The selected tab has a stronger fill, and neither state changes the width of the button.
- [Sidebar navigation](screens.html#sidePending) retains its accessible loading status. The temporary horizontal bar is gone. A small diamond appears for slower transitions, with a static version for reduced motion.
- [Find a company](screens.html#picker) draws one rounded focus border inside the field. The input has no extra border, outline or shadow. [Results](screens.html#pickerResults) retain their own keyboard selection indicator.
- [Today](screens.html#newsFeed), [Research](screens.html#research), [Pace](screens.html#paceSelected), [Portfolio](screens.html#portfolio), [the public menu](screens.html#publicHover) and [dark mode](screens.html#followingDark) share the revised palette. The violet, teal and gold diamonds retain their original colors. Primary actions use a violet, sapphire and deep teal gradient. The background and text use neutral shades. Financial gains and losses retain their separate colors.
- The research grid aligns symbols, prices and trend charts across cards. The phone layout keeps the quote with its company. Shared controls also cover calendar, manager, chart, projection, options and account views.

See the [changed files](changes.tsv) and [theme definitions](../../app/core/signature.css). To launch the app locally, follow [the setup instructions](../../README.md).

## Measured interactions

The [pending navigation readout](pending.json) records the small diamond and 330 ms delay. In the [phone keyboard check](keyboard.json), clearing the query retained focus and pressing Enter on IREN opened its preview.

The [previous measurements](r77-interactions.json) and [current measurements](r78-interactions.json) cover the same 18 states. Following and All companies each went from a 2 px bottom border on hover to 0 px. Sidebar keyboard focus retains a 2 px outline. The picker frame has a single 2 px border on desktop, phone and dark-mode previews.

## Local verification

- The [full suite](test-summary.txt) passed 3,190 tests. After the final style edits, the [targeted rerun](focused-tests.txt) passed 79 tests. Those counts overlap. The separate lint, format, type and offline data checks passed.
- The [production build](build.txt) and [API checks](api-checks.txt) ran locally. Next.js reported that it could not detect its ESLint plugin. The separate lint command passed with a zero-warning limit.
- The [Chromium log](browser-checks.json) covers 159 viewport and state combinations across 79 states. The final checks found no uncaught page exceptions or page-level horizontal overflow. 10 checks showed expected account or sign-in restrictions in offline preview. News, calendar, manager and valuation examples used temporary synthetic inputs outside the release source.
- The [rechecks](rechecks.json) cover two initial failures. The first range check was given a $50 sample instead of the $12.65 example. Replaying the matching data verified the $11.54 to $67.84 range and 81.4% gap to the high on Overview, Valuation and Forecasts. An early Activity check read the selection before it settled. The rerun waited for the selected tab to report its active state, then captured desktop and phone layouts. [Interaction checks](interaction-checks.json) include Pace, the public menu, keyboard handling and selected chart and option views. These are browser checks and visual reviews of captured screens. They do not establish complete physical device or live account coverage.

## Financial data

The [archive check](archive-50.json) verifies internal consistency for 50 saved observations. Only 26 had a complete Atlas range. All 26 had ordered values consistent with the recorded display. SOFI, IREN, NBIS and FPS lacked Atlas ranges in these records, and FOS was outside this sample. The [local fixtures](sample-coverage.json) show four Atlas results across six companies. The [analyst example](screens.html#exampleOverview) is a separate synthetic case. These checks do not measure current provider coverage or forecast accuracy.

R78 changes presentation and interaction. It leaves the models, provider integrations and [case selection rules](../r74/model-notes.md) in place. Live sign-in, live market feeds and the native iOS app were outside this review. There was no staging or production deployment.
