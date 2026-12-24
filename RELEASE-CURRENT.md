# AURYN Web and PWA · R74

See the [current setup and scenario guide](README.md) and [verification report](verification/r74/README.md).

---

## Historical project notes

# Web 17

See [the current release notes](START-HERE.md). Earlier notes follow for reference.

# AURYN workspace review | December 13, 2026

The 1.1.0-rc.1 candidate ships as complete source at the archive root. No deployment is included. Use the existing environment and the same root-level ZIP workflow. The historical installer for nested packages does not apply to this layout.

## Locate the changes

- Search after opening a company to find Recently viewed. Exact ticker matches take priority.
- Today, under News or Following, shows alerts, reviews and the largest estimated stock impact if covered. Mark read and Show all act on the existing inbox.
- Portfolio > Performance switches between Holdings prices and Actual account. Today's holdings at past prices can be compared with SPY and QQQ. This is a hypothetical price comparison.
- Research > Atlas > Peers opens a comparison of growth, operating margin and price returns. Change peers to enter up to three stocks. Open peer analysis passes the selected tickers to Compare. Save comparison requires a signed-in account.
- Research > Atlas > Business > Operating history shows compact annual charts with separate label rows. Research > Pace has larger range controls. On a phone, use the Section menu in Admin and Quick filters in Stock screener.
- Guides & legal > What's new lists the changes. The public /auryn-release.json path identifies this source as auryn-mobile-20261213-r2 without adding a build number to the footer.

## Mobile refinement | December 13, 2026

A panel draws its outside edge. Its rows draw one divider between adjacent entries. When two columns stack, the divider changes direction. This applies to the shared layouts in Today, Research, Watchlist and Portfolio. The changes also cover long earnings summaries, price risk, alerts, the ETF form, transaction dates and narrow legal headers.

- Research starts loading data and the page together on selection. A dated quote can appear while the rest loads. Reopening a recent ticker reuses its research when still available. The startup screen can still appear during initial sign-in or recovery.
- On phones, Portfolio waits to request history until Performance opens. Prices for a basket load in bounded parallel requests. Holdings, Performance and Allocation share fewer repeated totals. The allocation list shows percentages. Amounts in the contribution chart keep the currency sign and cents together.
- Peers checks for duplicate listings by normalizing company names. A depositary receipt and its corresponding ordinary shares can otherwise count twice. This is a name-based check and can miss spelling differences or merge matching names. The peer median excludes the selected stock.
- The price heatmap accepts valid top-level price fields even when unused nested metrics have an unexpected format. It still rejects unusable price evidence. The original live provider response was unavailable for replay.

## Verification

The local production build, 2,835 automated tests, lint, type checks, formatting, data audit and offline API checks passed. The cache test now distinguishes the identity check by its request path because the compiled account host can differ from the fixture host.

The browser review exercised 67 screens and interaction states at 320, 375, 402, 430, 768, 820, 1024 and 1366 CSS pixels. Additional checks covered populated and missing data, dark appearance, signed-out pages, long names and large dollar values. The last layout changes were rechecked on affected pages. These were Chromium checks with synthetic responses. Some panels exercised their missing-data states.

### Local timing comparison

Three runs per version used a 402 × 874 touch viewport with 180 ms added to route responses and 350 ms added to research responses. Times are medians from a saved company click or picker change. The baseline was the Workspace Flow archive. The comparison used the revised loading path before final layout adjustments.

| Observation | Baseline | Revised |
| --- | ---: | ---: |
| Start of MSFT research request | 709 ms | 79 ms |
| MSFT research page visible | 1,869 ms | 1,142 ms |
| Switch to NVDA in company picker | 1,105 ms | 593 ms |
| Blank heading between Research and MSFT | 3 of 3 runs | 0 of 3 runs |

These numbers measure when the page appears. Secondary panels can still be loading. The test uses simulated network delays and does not measure real market-provider latency.

### Repeat the regression check

Use a local test build with Node 24, Python Playwright and Chromium. From the project root run the commands below. Use the synthetic project URL so the fixture cookie matches the compiled app. Keep your deployment environment separate.

```sh
npm ci
NEXT_PUBLIC_SUPABASE_URL=https://auryntest.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=fake-key-test-only npm run build
npm run start -- -H 127.0.0.1 -p 3000
```

In another terminal run `python scripts/check-mobile-grids.py 3000`. Set `AURYN_CHROMIUM_PATH` for a custom executable. The check intercepts application requests with synthetic data. It flags overflow, coincident borders, split amounts, extra initial history requests and a late AAPL response replacing NVDA. Inspect layout changes visually as well. A clean geometry check cannot establish that every intended divider is present.

### Before rollout

On an installed iPhone PWA, open a saved ticker on cellular, switch quickly between two other tickers, then use Back. Check the selected company and quote date after resuming. In Portfolio, open Record with the keyboard displayed, check the date field and scroll to the submit button without saving. Verify the heatmap with a real response and revisit the previously reported BE close discrepancy and NBIS zero-volume dates. This handoff leaves preproduction and production unchanged.

## Earlier notes

### Archived source candidate — November 17, 2026

Version: 1.0.0. Status: implementation review and internal testing.

This document describes the current source handoff, not a production deployment, a guarantee that every paid endpoint is available, or completed desktop/mobile acceptance. Earlier release notes and historical validation results are preserved in `docs/release-notes-nov08-historical.md`; they are not current verification evidence.

## Scope

This pass refines the existing working implementation toward the supplied design. It is not a claim that a new codebase was independently built from zero or that every screen exactly matches Figma. Useful existing research, paid-product groundwork, account controls, and specialist tools are intended to remain accessible. Duplicate presentation is consolidated rather than treated as permission to remove features.

## Implemented in this candidate

- Compact research, Today, comparison, and portfolio presentation. Existing calculations and specialist tools remain separate from visual refinements; no financial accuracy claim follows from a layout change.
- Settings places signal controls first, provides section navigation, and consolidates position concentration, cash reserve, and modeled options-loss preferences into one guardrail section. These are decision-support reviews, not order execution or trading restrictions.
- Saved research-panel visibility is applied without changing provider permissions or subscription entitlements. Research style, horizon, depth, appearance, chart/watchlist defaults, and account controls remain available.
- Support inbox refresh and filter reset, clear external-email reply behavior, and a distinction between provider acceptance and delivery. Retry behavior remains a real resend operation, not a preview action.
- Compact owner handbook and help reading surfaces. Help search trims spaces, reports matches, and can be reset. Owner-only content and authorization remain protected.
- Aligned pricing and footer layout, retained plan and legal links, and concise current What's New notes. Candidate notes do not trigger a published-release announcement.

## Important boundaries

- Account history must not be presented as reconstructed performance from today's holdings. The implemented ledger workflow requires supported complete records and dated evidence; missing evidence must remain unavailable rather than invented. Holdings gains/losses and current allocation are different measures.
- Price timestamps, missing datasets, and provider coverage still matter. A successful refresh does not prove a new market observation or universal endpoint entitlement.
- Additional notification delivery is not active. Existing in-app alert setup must not be described as email/push delivery.
- Analyst targets, conditional valuation scenarios, historical ranges, and Pace answer different questions. No reference-provider parity, future-return accuracy, or new independent validation is claimed here.
- Paid-product groundwork has not been declared production-ready merely because its controls exist. Live provider access, supported datasets, billing, communications, and sensitive account actions require their own verification.

## Verification status

Focused settings, guardrail, help, admin/support, access, and release-note tests have been run during implementation. TypeScript and ESLint have also been run on the working tree. Exact final integrated test totals belong to the final build report because other changes can still occur before packaging.

Still pending as acceptance criteria: end-to-end live-data checks, the complete screen/interaction inventory against the supplied reference, desktop/mobile/installed-app review, independent financial/reference reconciliation, and confirmation of complete paid-plan endpoint coverage. Do not label the application fully verified on the basis of unit tests alone.

## Delivery

This work does not deploy the application, send support messages, purchase services, or change live account data. Deployment and environment configuration are separate from the source handoff. Do not apply historical SQL or migration instructions solely because they appear in archived notes; use the current setup documentation and verify the intended environment first.
