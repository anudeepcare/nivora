# R87.1 mobile web and PWA verification

## Research and heatmap layout

Chromium rendered the Next.js preview using **synthetic demo data**. All preview prices, holdings, screen counts and percentage changes are illustrative. Measurements are in CSS pixels. This check used browser viewports. Safari on a physical iPhone and installed PWA behavior still need a device check.

| Area | Widths tested | Observed result |
| --- | --- | --- |
| Research on phones | 320, 355, 390, 430, 570 | One 50 px row with Overview, Pace, Valuation and a native menu for all nine sections. No clipped buttons or horizontal overflow. |
| Research on tablet and desktop | 768, 1366 | Nine direct buttons. Heights of 98 and 52 px respectively. No horizontal overflow. |
| Watchlist and portfolio heatmaps | 320, 390, 580 | No horizontal overflow. Tiles measured 134 × 75 at 320 and 111 × 75 at 390. Multiple watchlist sectors appeared in a native filter. Portfolio tiles displayed holding values. |
| Wider heatmaps | 768, 1366 | No horizontal overflow. Desktop sector buttons and proportional holding areas remained visible. |

Switching between Financials, Ownership and Pace updated the active selection and URL. The separate server-rendered stress fixture had 100 synthetic market-cap weights with a 500-to-1 ratio. It retained all 100 names, distinguished one missing return from one flat return and counted 99 comparable moves. The CSS test checks the switch to a ranked grid in containers up to 620 px wide.

## Quote reconciliation

A midnight UTC equity date label can be shifted back a day by a timezone conversion. Extended trades still use exchange time. Expired after-hours prices can also lack the prior regular close. For a closed US session the heatmap can now recover the last two exact scheduled daily bars from matching Research history or a cached one-month chart. Background requests are limited to six missing equity symbols per recovery batch. Charts must be captured after the close. An unavailable comparison keeps a reason. Equities and rolling crypto have separate dated breadth counts.

In a synthetic six-row case, three regular closes were usable. Adding matching bars for two of three expired trades yielded five usable changes and one explicit missing close. The original watchlist snapshot was unavailable, so its actual recovered count remains unknown.

Separately, all 210 captured Research records supplied a regular close. With each quote withheld, the history path reproduced all 210 closing prices exactly and all 210 changes within 0.0000001 percentage points at their recorded retrieval times. This checks consistency within the same data source. Independent quote accuracy and live recovery during a provider outage remain unverified.

## Repeatable focused checks

All 77 checks passed with zero skips. Targeted ESLint passed.

```bash
node --test tests/{selection-navigation,r40-research-navigation,research-r34-alignment,release-review,research-mobile-fit,research-compact-tabs,active-overview-integration,studio-r65-render,heatmap-observations,stock-screener,r871-heatmap,r871-mobile-heatmap}.test.mjs
node_modules/.bin/eslint lib/{selection-navigation,heatmap-observations}.ts components/{StudioHeatmap,Research}.tsx
```
