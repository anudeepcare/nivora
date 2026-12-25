# AURYN R86.4

Private release candidate for web, installed PWA and the API used by iOS 0.22.0 build 52. No deployment or App Store upload was performed. Matching server code is required for the closed-session changes.

## Prices and dates

When US regular and extended trading are over, the display API looks for a daily bar for the expected session and its immediately preceding US trading day. It requests daily prices and split events from EODHD through the existing cached quota guard. The first closed-window read can cost two provider units for those datasets, plus a profile lookup when needed. An unavailable daily bar can fall back to the labeled quote. Live and extended quotes keep their own basis in their active windows. A portfolio's earlier cached late trade cannot override a confirmed close after the window ends. The exchange schedule covers 2026–2028. Alerts and trading policy have separate requests.

Today shows the device date on the banner. Dated stock changes use their own trading session. Crypto has a separate line in the combined view. The Watchlist reports missing change data separately from missing prices. A quote cannot establish a daily movement by itself.

## Valuation

Atlas reruns each eligible base calculation at 9%, 10% and 11% annual discount rates. Growth, share count assumptions, terminal multiples and the set of contributing models stay fixed. In a cash-flow calculation both the discounted annual flows and terminal value use the new rate. An earnings-only valuation keeps its cash stress case separate. A directional reading more than 10% from the reference price is marked highly sensitive if the rate test crosses that price. The test does not adjust estimates to another site. Under the Atlas information control, read the rate range alongside the valuation assumptions. On iOS use scenario details.

On December 24 snapshots the R86.4 base case matched the prior raw estimate to within $0.000001 across 207 companies. Two were withheld by the existing guard. In a separate implementation comparison on 664 existing inputs, the server TypeScript and bundled iOS JavaScript agreed on amounts, rates and valuation status. A published estimate was available for 502. Of these, 66 spanned the reference price under the rate test. None reversed a firm directional reading under this rule. Other stocks retain the existing fallback or unavailable state. These checks concern arithmetic and consistency. They cannot establish future returns.

## Verification

The production build, type checking, formatting, lint, API checks and local service-worker upgrade from R86.3 passed. The first full test run passed 3,322 of 3,323. The date watcher then moved to a single timer with independent local and exchange rollovers. The 24 affected tests passed on rerun, including the previously failing Today assertion and a new rollover test. The final production build and API and PWA smoke tests passed. The build prints a warning that Next.js does not detect its ESLint plugin in the existing config. The standalone lint command passed.

The browser checks covered 320–1440 CSS pixels, research navigation, Ask, the fixed dock, watchlist filters, mixed assets, list paging, four preset screens and a custom screen. Local demo data and mocked network connections were used. No live brokerage changes or provider purchases were made.

The iOS project, property lists, assets, Swift syntax and JavaScriptCore smoke tests were checked offline. The iOS source remains unsigned. Xcode compilation, VoiceOver, on-device layouts and installed PWA behavior on physical devices require Apple hardware.
