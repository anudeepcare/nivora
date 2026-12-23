# AURYN: 50-stock verification, December 23, 2026

**Release not approved.** This is an audit report, not a final release.

## Results

- Two EODHD read-only checks: 52/52 successful each (50 stocks, two ETF controls). 50/50 stock analyst targets and reported revenue; independent ranges 26/50 after revision, down from 29/50; 49/50 Pace levels.
- Market cap was not independently reconciled for any stock: EODHD period-average diluted shares are not point-in-time ordinary shares. Provider cap is separately labeled.
- 48 eligible histories: 13 Pace wins, 8 ties, 27 losses versus equal monthly investing. Mean terminal value difference −1.3482%. $100/month, following-session open, equal cash funding, no dividends, fees or interest. Only one eligible v7 period; not out-of-sample proof. FPS and CRWV lacked sufficient replay history.
- Full suite: 3,079/3,126 pass; 47 fail (before final sensitivity gate and spacing patch). Previous full suite 3,103 pass, 23 fail. Some tests describe replaced navigation; financial behavior failures remain.
- Selected final real data check: high-sensitivity NVDA/MP withheld from entry screen; MSFT P1/Buy and NFLX P3/Wait still require unified decision policy.
- Footnte HIMS/META spot check only. Valuation parity, predictive accuracy, superiority to Footnte/DCA Optimizer are NOT established.

## Visual QA

Desktop public home/login, public research example, desktop research fixture, 768px portfolio fixture, 390px research fixture rendered. Corrected light-mode hero contrast, enabled public research example without login, removed hidden mobile tabs; all ten reachable, Forecasts activated in third preview. Mobile summary still too tall, compact grid changed locally afterward, not re-rendered. Fixtures are illustrative and different from live audit data. Public Markets currently points to a tour rather than a genuine market preview. Full authenticated routes, heatmap, super investors and all screen states/breakpoints remain unverified. No production, staging or GitHub modification.

## 52-symbol audit (second data pass)

Close is the settled reference December 22, 2026; monetary values use ticker quote currency. Independent conditional Atlas values are NOT analyst targets. Dashes are unavailable/withheld. SPY/QQQ are excluded from stock counts.

| Ticker | Close | Prior base | Bear | Base | Bull | Analyst | Pace | Decision | Pace replay Δ |
|---|---:|---:|---:|---:|---:|---:|---:|---|---:|
| AAPL | 341.54 | 261.96 | 217.98 | 284.06 | 342.73 | 350.33 | 1 | Watch | 0.00% |
| AMD | 475.64 | 120.40 | 511.97 | 781.25 | 1,400.80 | 643.33 | 1 | Buy | -0.91% |
| AMZN | 272.83 | — | 255.02 | 334.81 | 502.72 | 327.20 | 1 | Review | -2.02% |
| APP | 497.60 | 412.07 | 553.74 | 844.92 | 1,266.33 | 490.69 | 1 | Buy | -14.60% |
| ASTS | 30.12 | — | — | — | — | 53.32 | 4 | Review | -3.73% |
| AVGO | 388.94 | 262.82 | 651.65 | 833.63 | 1,051.08 | 502.07 | 1 | Buy | -6.34% |
| BABA | 84.65 | — | — | — | — | 153.92 | 4 | Review | 1.58% |
| BAC | 46.53 | — | — | — | — | 61.20 | 4 | Buy | 0.00% |
| CEG | 279.81 | — | 325.57 | 393.42 | 496.69 | 334.45 | 1 | Watch | -1.91% |
| CIFR | 6.65 | — | — | — | — | 21.86 | 4 | Avoid | 1.02% |
| COIN | 97.08 | — | — | — | — | 172.36 | 4 | Review | -0.96% |
| COST | 1,047.70 | 318.38 | 826.72 | 1,069.46 | 1,172.67 | 1,117.44 | 1 | Buy | -0.22% |
| CRWD | 253.46 | 47.89 | — | — | — | 257.89 | 1 | Review | -1.90% |
| CRWV | 52.27 | — | — | — | — | 105.68 | 4 | Review | — |
| CVNA | 81.02 | 42.63 | — | — | — | 82.45 | 1 | Watch | -12.95% |
| DIS | 132.15 | 84.46 | 123.14 | 139.31 | 188.46 | 138.43 | 1 | Buy | 0.00% |
| FPS | 23.56 | — | — | — | — | 38.00 | — | Review | — |
| GOOGL | 289.92 | 16.27 | 239.77 | 326.63 | 454.40 | 391.76 | 2 | Buy | -1.03% |
| HIMS | 13.13 | 1.55 | — | — | — | 22.50 | 4 | Review | 3.04% |
| HOOD | 75.31 | — | — | — | — | 115.91 | 3 | Wait | -0.26% |
| IREN | 12.34 | — | — | — | — | 48.15 | 4 | Review | -1.56% |
| JPM | 307.50 | — | — | — | — | 369.96 | 1 | Watch | 0.00% |
| KTOS | 34.45 | — | 30.70 | 52.42 | 77.31 | 70.88 | 4 | Review | -2.32% |
| MELI | 1,508.90 | 6,850.65 | — | — | — | 2,129.68 | 4 | Wait | 0.00% |
| META | 732.04 | 126.30 | 562.02 | 775.83 | 1,037.11 | 840.88 | 1 | Buy | -8.31% |
| MP | 40.83 | — | 3.80 | 5.00 | 25.01 | 62.94 | 2 | Review | -1.22% |
| MSFT | 458.91 | 78.10 | 507.35 | 634.71 | 738.24 | 634.14 | 1 | Buy | -0.24% |
| NBIS | 93.03 | — | — | — | — | 218.27 | 4 | Review | 1.88% |
| NFLX | 63.22 | 65.59 | 25.06 | 75.01 | 123.20 | 83.24 | 3 | Wait | -0.99% |
| NOW | 78.90 | 110.84 | 43.11 | 129.13 | 212.07 | 147.17 | 4 | Wait | -1.18% |
| NVDA | 134.93 | 174.28 | 375.84 | 578.74 | 753.55 | 231.21 | 4 | Wait | -1.14% |
| OKLO | 20.39 | — | — | — | — | 46.78 | 4 | Avoid | -0.96% |
| ORCL | 118.06 | — | 155.34 | 222.45 | 321.36 | 204.25 | 3 | Review | -0.51% |
| PANW | 492.88 | 133.79 | — | — | — | 436.18 | 1 | Watch | -1.17% |
| PGY | 14.73 | 59.70 | — | — | — | 29.40 | 2 | Wait | 5.65% |
| PLTR | 205.75 | 44.64 | 151.69 | 198.70 | 256.60 | 224.84 | 1 | Buy | -11.10% |
| QQQ | 669.19 | — | — | — | — | — | 1 | Review | 0.00% |
| RBLX | 75.43 | 62.06 | — | — | — | 58.29 | 1 | Review | 0.63% |
| SAP | 201.36 | — | — | — | — | 283.75 | 1 | Watch | 0.00% |
| SE | 76.13 | 72.76 | 103.78 | 219.35 | 358.97 | 128.48 | 3 | Wait | 2.48% |
| SHOP | 176.01 | 58.43 | 117.31 | 174.73 | 232.21 | 177.72 | 1 | Buy | 0.00% |
| SNOW | 294.59 | 100.02 | — | — | — | 431.24 | 1 | Review | 0.12% |
| SOFI | 12.98 | — | — | — | — | 20.38 | 4 | Review | 1.11% |
| SPY | 728.57 | — | — | — | — | — | 1 | Review | 0.00% |
| TSLA | 392.16 | 7.16 | 54.01 | 119.53 | 248.62 | 407.37 | 1 | Watch | 0.00% |
| UBER | 60.92 | 107.21 | 42.50 | 107.20 | 201.41 | 94.67 | 4 | Wait | -0.37% |
| UNH | 344.11 | — | — | — | — | 464.69 | 1 | Watch | 0.74% |
| USAR | 5.58 | — | — | — | — | 20.34 | 4 | Avoid | 4.05% |
| VRT | 181.71 | 224.97 | 154.87 | 290.37 | 432.75 | 306.89 | 2 | Wait | -7.29% |
| VST | 148.22 | 126.92 | 93.77 | 185.55 | 346.54 | 198.92 | 1 | Buy | -4.06% |
| XOM | 158.67 | 294.13 | 92.42 | 245.88 | 403.26 | 183.57 | 1 | Buy | 0.01% |
| ZETA | 38.05 | 27.88 | 20.68 | 34.35 | 55.14 | 42.79 | 1 | Buy | 2.24% |

## Five-symbol sensitivity gate (third protected preview)

| Ticker | Close | Base | Status | Decision | Pace |
|---|---:|---:|---|---|---:|
| NVDA | 134.93 | 578.75 | High sensitivity | Wait | 4 |
| MP | 40.83 | 5.00 | High sensitivity | Review | 2 |
| MSFT | 458.91 | 634.71 | Undervalued | Buy | 1 |
| NFLX | 63.22 | 75.01 | Undervalued | Wait | 3 |
| HIMS | 13.13 | — | Model not established | Review | 4 |

## Failed automated checks (second revision)

- public home leads with the benefit and an account action without fabricated investment claims
- public navigation opens accessibly, closes on Escape, and closes after a destination is chosen
- Outcome evidence keeps missing status visible and diagnostics accessible without tall prose rows
- lower prices preserve a supported earnings entry when business inputs do not change
- rapid revenue growth does not inherit a mature cash-flow headline model
- a small daily price change leaves confirmed Pace and the business decision stable
- conflicting outstanding shares preserve the EPS fallback without an order-dependent Buy
- interior headers and public navigation do not reuse the decorative edition graphic
- EOD financials preserve zero, compatible currency and positive spending
- Rebuild the case without a stored snapshot
- public Product navigation targets the actual connected tour, without repeating the same three questions
- Research chart pages keep every saved company reachable with four bounded charts and clamp after deletions
- Hover styles are scoped by device capability in workspace, research and public controls
- phone market navigation exposes every view through a labeled selector, desktop row preserved
- Research owns a scoped layered surface without altering compact mobile identity
- public lower page uses a reading layout and one public menu, retaining all destinations
- public opening links real routes and illustrates the product without fabricated prices
- accessible Explore menu and responsive artwork have scoped classes
- Explore opens, switches real destinations and closes on Escape/outside pointer
- public method and utility paths do not depend on opening repetitive question cards
- product and lower content share one gutter and support stays a short visible link
- public menu uses normal-flow positioning so it scrolls away
- both public demo CTAs document-navigate directly to the account-free walkthrough
- Research separates major destinations from evidence rails without changing names or entry points
- dated provider share counts bridge independent current price without inventing a market-cap observation
- share units in millions are explicit and conflicting whole-share units are withheld
- a complete balance-sheet share fact carries its actual end date and filing knowledge
- synthetic IREN HIMS CIFR NBIS normalize dated shares into automatic revenue scenarios without injected listing dates
- primary research lenses use flat icon and text tabs with selection and keyboard focus
- Research secondary view controls share the style without changing the main lens navigation
- inner rails have isolated styling hooks, preserving selection keyboard handling
- scenario consensus and indicator cards align without nested borders
- all eight shipped research controls SSR with a unique active section and matching destination
- populated Research routes open their actual top-level evidence branch
- Scenarios and Events do not wrap concise status or a closed disclosure in empty panels
- primary lenses remain flat icon and text tabs with a restrained selected underline
- Research view-level navigation adopts flat underline contract without changing state semantics
- Scenarios uses one live analyst source without an EOD duplicate or analyst-derived fallback headline
- Scenarios removes Test assumptions and all personal calculator mounts per latest instruction
- Atlas exposes the same real conditional cases, without treating them as independent Value evidence
- the selected fiscal period carries through to Atlas and does not replace the default
- malformed qualified values never displace an eligible outlook
- real public opening displays original brand and actionable sign-in/signup/product preview links
- shared scenario surface keeps conditional horizons visible and all views use it
- reported multiples never acquire a positive color from their array position
- yield numbers carry their percent unit
- ordinary stock footnotes never claim they are crypto

## Required before release

Resolve financial regressions, unify and calibrate the Atlas/Pace decision policy, complete independent data reconciliation and walk-forward validation, use sector-specific assumptions for unsupported businesses, validate every route/state and desktop/tablet/phone layout, and pass behavior-based regression tests. No final ZIP until these gates pass.
