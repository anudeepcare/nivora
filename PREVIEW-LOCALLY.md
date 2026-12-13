# AURYN Atlas Studio

Open `review/AURYN-Atlas-Studio-Review.html` in a browser to compare local captures without running the app. Start with the homepage, then use the menu to compare Help, sign-in, stock research and account screens. The account screens display a local configuration warning when authentication is unavailable. The test summary and measurements are in `review/AURYN-Atlas-Checks.json`. Keep the existing environment configuration when deploying. The review folder is excluded from Vercel uploads.

## Local preview

Use Node 24 and run these commands from the extracted folder on macOS or Linux.

```sh
npm ci
AURYN_ENABLE_PREVIEW=true npm run dev -- --hostname 127.0.0.1 --port 3000
```

Open [Today](http://127.0.0.1:3000/preview/overview). The preview uses illustrative data and disables account writes. Some feeds and live screening require an authenticated environment. No service credentials are included. Stop the preview with Control-C.

- Choose a headline to change the chart. Use the external arrow to open its source. Select a date range, then use arrow keys on the chart to inspect closing prices. Back to briefing restores the lead.
- Open [AppLovin](http://127.0.0.1:3000/preview/research/APP) to check Atlas. The main price includes the quote basis. The chart shows historical closes.
- Check [Screener](http://127.0.0.1:3000/preview/discover), [Watchlist](http://127.0.0.1:3000/preview/watchlist) and [Portfolio](http://127.0.0.1:3000/preview/portfolio).
- Review light and dark modes using the header. New sessions start in light mode.

Run `npm run build` to compile the production app. Local fixture routes are intentionally limited to the development server. The archive includes no installed dependencies, account secrets or build caches.

## Testing Atlas and the phone layout

From the project root, run `npm test` and `npm run build` before starting the development preview above. Use a separate terminal for the following checks while the preview is running on port 3000. Python 3.12 and Playwright 1.62 were used for this review.

```sh
python3 -m venv /tmp/auryn-ui-env
/tmp/auryn-ui-env/bin/python -m pip install playwright==1.62.0
/tmp/auryn-ui-env/bin/python -m playwright install chromium
AUDIT_DIR=/tmp/auryn-results CAPTURE=1 /tmp/auryn-ui-env/bin/python scripts/verify-layouts.py
```

Set `PORT` if using a different port. Set `AURYN_CHROMIUM_PATH` to test with a local Chromium binary. Omit `CAPTURE` to skip optional screen captures. The runner executes all eight scripts and returns a nonzero exit code if any fail.

- Interface checks open every Settings category at ten widths. They exercise plan disclosures on both pricing pages, the range strip with an optional market cap, provider logos, the home page action and the compact footer in both themes.
- Comparison checks cover the APP fixture at 12 widths in both themes. They measure the three outcomes, price bars, gaps from the reference, full-width Atlas rows and Options cells. They also open the price details, tap the base case and exercise the comparison slider.
- Workspace checks cover the Today movement bars, Screener guide, Research search, Watchlist filters and Portfolio allocation.
- Atlas checks measure safe-area spacing and theme colors across public, account and research pages. They also check Portfolio actions, Screener presets, saved ticker selection and indicator filters.
- Touch checks exercise Today, Pace, Events and Options with simulated phone insets.
- Phone checks follow the public header past the first screen, open Explore, stress-test company names, check the last Watchlist action and simulate the onscreen keyboard. They also check Settings, Technicals, Indicators, all five advanced studies and a local render of the owner handbook controls. The label stress test replaces only display text in the browser.
- Responsive checks cover public pages and local application views including ten MSFT research sections. They check selected controls and alignments in addition to page overflow. The checks do not cover sign-in, billing, account writes or live data.

## Release review

- Keep the preview flag off in production. Use the existing environment configuration. The package includes the full source at the archive root.
- Check real account access with Google, X and email on a configured staging deployment. Confirm that the active plan, owner access, cancellation route, saved preferences and sign-out match the account. The preview disables account changes.
- On a populated symbol, verify that the range marker and distance from the high use the same completed close. Open Events, expand both lists, and check that closing each list leaves its control below the last visible row. Try Options with more than one screen of expirations. Center, Largest and the date controls should bring the selected cell into view.
- Check light and dark mode in both Safari and an installed app after updating the service worker. Confirm the keyboard, bottom navigation and status bar on a physical phone.

Use the same symbol, period, theme and account to compare devices. Check large text, reduced motion and long company names. The measurements in the archive cover Chromium with simulated insets. They cannot establish which version a hosted deployment or an installed app serves.

- Interaction checks cover the Explore menu, Help filters and answers, account modes and rapid Research switches. They check both the system and in-app reduced motion preferences.
