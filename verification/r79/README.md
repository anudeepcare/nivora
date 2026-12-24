# AURYN Web and PWA · R79 mobile review

24 December 2026 · Private source package

Open [the comparison gallery](screens.html). Start with Portfolio holdings, Research overview, Analyst targets and Ownership. The Compare button shows simultaneous captures when the same screen was recorded in both builds. Select a capture to inspect it at full resolution. Each width represents CSS pixels. The white bands simulate the insets occupied by a phone's status and gesture areas.

## What changed

| At 402 × 874 | R78 | R79 |
| --- | --- | --- |
| Space shared by shares, average cost and weight | 124 px | 346 px |
| Space shared by the two purchase controls | 104 px | 346 px in a separate row |
| Company navigation | Three rows, 124 px tall | One swipeable row, 44 px tall |
| Position details | A generic rule applied button layout to every detail group | Dedicated facts, quote, Pace and action groups |
| Analyst range | Price and percentage split apart | One aligned group per target. Very narrow screens use rows. |

Research, Ownership, Charts and the Research library keep the current choice visible as the view or viewport changes. A fade marks additional choices. The user can swipe freely and use the keyboard to navigate. Company detail panels share the same horizontal inset. Pace status, quote times, bottom navigation and chart loading feedback received separate mobile adjustments. The UI keeps disclosure dates and price qualifications while removing provider names from the adjusted customer-facing copy. See [changed paths](changes.tsv).

## Evidence and limits

- [Browser measurements](browser-checks.json) cover 88 selected R79 captures across 43 views. Forty-seven have R78 comparisons. The measurements check full-page overflow, navigation bounds and, where present, position labels, action sizes and overlap. Visual inspection also covered selected light and dark views, larger root text, sample portfolio cards, desktop tables, phone landscape, alerts, public pages and all nine company sections.
- The browser was Chromium 158 with touch emulation, a simulated standalone flag and 59 px top and 34 px bottom safe areas on small viewports. The main phone size was 402 × 874. Holdings checks ranged from 320 to 1440 px. These checks do not reproduce all Safari behavior. An installed iOS device and a signed-in production account were unavailable.
- Browser interactions opened Add purchase and managed purchase history without saving, navigated all six Ownership choices, selected the first and last items by keyboard, switched all five Research destinations on a narrow phone and searched for IREN. The account and research captures use local development preview. A separate test copy supplied multiple lots, the illustrative target range and ownership records. The gallery shows access messages where connected feeds or authentication are disabled. Calendar and investor data, sign-in, saved trades and live quotes were not exercised.
- [Production browser check](production-browser.txt) used the local production server and initially served the R78 worker from a test proxy. The next load offered the R79 update. Tapping Update & reload activated it, confirmed the R79 marker, and the public Explore control opened and closed. [Worker check](worker-check.txt) confirmed the waiting state, activation and offline fallback. Only the offline page and icon were in the test cache.
- The full Node suite passed 3,194 tests with no skips. Data audit, lint, type checking, formatting, production build and API regression scripts passed. Next generated 80 static pages and warned that the framework ESLint plugin was undetected. The separate ESLint command passed with zero permitted warnings. Production isolation checked 107 traces. The application, components, libraries, public files, tests and scripts were compared against the clean build input.
- The [50-symbol archive](archived-checks.json) checked historical consistency. It includes 26 complete Atlas ranges and 48 Pace comparisons. The [six local examples](sample-checks.json) include four Atlas ranges and two examples with insufficient evidence. The offline regression gate permits differences from its historical baseline. This release preserves the financial formulas and provider integrations. None of these results establish current live provider coverage or guarantee valuation accuracy.
- This ZIP is private and has not been pushed or deployed. An installed app can offer this update only after its host serves the new build. Save edits before accepting a reload.

## Repeat the mobile regression

The [browser script](mobile-smoke.mjs) checks the included local preview without account credentials. It takes a Playwright Chromium browser through the holding cards, purchase dialogs and nine research sections. Run it on a development workstation with Playwright and its Chromium browser installed. These optional test tools are separate from production dependencies.

From the project root start the local preview with `AURYN_ENABLE_PREVIEW=true npm run dev -- --hostname 127.0.0.1`. In another terminal run `node verification/r79/mobile-smoke.mjs 3000`. The script accepts a different local port and never submits a trade.
