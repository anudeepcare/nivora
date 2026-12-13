# AURYN workspace review | December 13, 2026

The 1.1.0-rc.1 candidate ships as complete source at the archive root. No deployment is included. Use the existing environment and the same root-level ZIP workflow. The historical installer for nested packages does not apply to this layout.

## Locate the changes

- Search after opening a company to find Recently viewed. Exact ticker matches take priority.
- Today, under News or Following, shows alerts, reviews and the largest estimated stock impact if covered. Mark read and Show all act on the existing inbox.
- Portfolio > Performance switches between Holdings prices and Actual account. Today's holdings at past prices can be compared with SPY and QQQ. This is a hypothetical price comparison.
- Research > Atlas > Peers opens a comparison of growth, operating margin and price returns. Change peers to enter up to three stocks. Open peer analysis passes the selected tickers to Compare. Save comparison requires a signed-in account.
- Research > Atlas > Business > Operating history shows compact annual charts with separate label rows. Research > Pace has larger range controls. On a phone, use the Section menu in Admin and Quick filters in Stock screener.
- Guides & legal > What's new lists the changes. The public /auryn-release.json path identifies this source as auryn-workspace-20261213 without adding a build number to the footer.

## Verification

All 2,833 automated tests, type checks, lint, production build and offline API checks passed locally. UI checks used simulated data in Chromium. Before release confirm a signed-in account and the installed iOS app with real provider data, including the BE close discrepancy and NBIS zero-volume dates from the previous audit.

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
