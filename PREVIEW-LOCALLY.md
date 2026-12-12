# AURYN Edition

Use Node 24 and run these commands from the extracted folder on macOS or Linux.

```sh
npm ci
AURYN_ENABLE_PREVIEW=true npm run dev -- --hostname 127.0.0.1 --port 3000
```

Open [Today](http://127.0.0.1:3000/preview/overview). The preview uses illustrative data and disables account writes. Some feeds and live screening require an authenticated environment. No service credentials are included. Stop the preview with Control-C.

- Choose a headline to change the chart. Use the external arrow to open its source. Select a date range, then use arrow keys on the chart to inspect closing prices. Back to briefing restores the lead.
- Open [AppLovin](http://127.0.0.1:3000/preview/research/APP) to check Atlas. The main price includes the quote basis. The chart shows historical closes.
- Check [Screener](http://127.0.0.1:3000/preview/options), [Watchlist](http://127.0.0.1:3000/preview/watchlist) and [Portfolio](http://127.0.0.1:3000/preview/portfolio).
- Review light and dark modes using the header. New sessions start in light mode.

Run `npm run build` to compile the production app. Local fixture routes are intentionally limited to the development server. This package replaces the earlier sidebar bundle and includes no installed dependencies or build caches.
