# AURYN R87.0 — consolidated verification
**Private release candidate • December 25, 2026 (Houston)**
Web/PWA 1.1.0-rc.3 · native iOS 0.22.0 (58) · layout `auryn-studio-20261225-r87-0`

## Release decision

This handoff continues the supplied R86.9 sources, without recreating the project or repeating the prior external data acquisition. It is a source release candidate, not a live deployment, signed app, or certification of investment accuracy. No GitHub push, public preview, AURYN production account operation, database mutation, new live market-provider bulk request or App Store submission was performed. A read-only connected holdings lookup was used only to compare symbol coverage. Keep the packages and associated historical audit evidence private.

## What changed

| Area | Web / PWA | iPhone / iPad |
|---|---|---|
| Financial statements and Atlas | Validate reporting vintage, filing availability dates, capex signs, share counts, split timing and financial ratio finiteness. Explicit cash-flow proxy assumptions, financing/interest coverage and operating-profit warnings. | Same shared deterministic engine; native calculation bundle regenerated. |
| PACE / contribution | Keep the P0–P4 model, owner versus entry actions, DCA planner and publication gates; replay both ownership modes on the archived 664 records. | Same shared calculation; direct contribution and research tool entries. |
| Heatmap | Separate equity observation dates and rolling crypto dates, exclude undated/older observations from breadth and color, retain underlying observations and market screen. | New native equal/weighted heatmap for saved symbols, owned positions and large-cap screen; accessible table, same session distinction and masked portfolio amounts. Limited to returned data. |
| Managers / superinvestors | Preserve reported manager directory, filing details and history, with existing backend data source. | Direct navigation, holdings and up to eight quarterly reports, CIK/report-period identity checks and comparable-quarter change handling. A filing is not a live manager portfolio. |
| Tax | Manual local-only US purchased taxable stock lot scenario: gross/net proceeds, basis, gain/loss before taxes, calendar anniversary, loss review window; no tax liability or automatic wash-sale determination. | Same manual scenario and rounding; inputs cleared on dismissal. No inference from brokerage holdings. |
| Ask AURYN | Authorized dated records fallback when AI cannot run; optional bounded SEC filing excerpts and licensed issuer headlines, verified links and source dates. No unrestricted web search; source evidence does not establish a claim by itself. | Matched source IDs, excerpts, filing/headline link and fallback notice. |
| UX | Portfolio tools, heatmap coverage/readout, existing research navigation and responsive layouts retained. | Direct Research/Screener/Portfolio tools, adaptive heatmap/list and manager views. Device and accessibility behavior require Apple's simulator/device. |
| Release operations | Presence-only deployment preflight, release metadata, service worker update, private instructions and source inventory. | Same build identifier, private Xcode verification and paired API instructions. |

## Financial accuracy — evidence, not promotional claims

The archived 664-record sample comprises 64 portfolio-linked equity symbols and 600 others. All records used saved December 24 observations. The R87 deterministic replay uses exactly the same data, not a refreshed live market feed. A read-only connected Finances holdings query on December 25 returned 86 positive, non-cash equity/ETF holding rows, representing 64 distinct equities and 16 distinct ETFs. All 64 equity and 16 ETF symbols match the archived instrument set. This confirms coverage of the returned connected holdings, not real-time ownership or completeness of unconnected accounts. No individual holdings, quantities, costs, account IDs or balances from the connector are included in this package. ETFs are not appropriate for a corporate earnings/FCFE valuation; mixed-asset checks below use their archived OHLC/split data and synthetic lots.

| Check | Actual result |
|---|---:|
| Raw Atlas / published Atlas / displayed scenarios / financial periods | 664/664 exact web-native results in each category |
| Complete cash-flow identities | 647 valid; 17 unavailable; 0 invalid |
| Corrected filing availability dates | 8 |
| Latest core statement amounts changed | 0 |
| Published valuations | 500 before and after; 0 numerical changes |
| High sensitivity | 378 before and after |
| Additional explanations | 2 non-operating-profit and 16 interest-coverage flags |
| Focused finance suite | 90 passed, 0 failed |

A common model across platforms is a requirement for consistency, **not proof of correct valuations**. No competitor fair value or ticker-specific constant is an input. The same sample reproduces APP $458.68 and META $675.43 Atlas base, both high sensitivity. An older screenshot is not the R86.9 numerical baseline.

The five remaining saved feed discrepancies are reconciled analytically to the issuer's filed statements or identified as different definitions. BAC net-of-interest/provision scope, CAT leased/non-leased capex scope, and reported FCF for MCK, MSCI and ZBH are documented in the detailed financial evidence (included in Web/PWA `verification/r87/FINANCIAL-SOURCE-RECONCILIATION.md`). The vendor cache was deliberately not overwritten without genuine dated component evidence. APP and META issuer-defined FCF also removes finance-lease principal; the normalized capex proxy is not full FCFE. Net borrowing, lease and bank provision fields must be normalized from consistent licensed or filed inputs before richer valuation calculations can be verified.

### Independent industry benchmarks

The previous R86.9 archive already compared 1,156 saved fair-value observations from nine publishers and 210 companies. These are retained comparison results, **not freshly acquired R87 market estimates**. Because all 500 published Atlas values in the same input replay are numerically unchanged, no smaller gap is demonstrated.

| Comparison from archived R86.9 | Pairs | Median absolute gap | Mean absolute gap |
|---|---:|---:|---:|
| At least 3, same date and price | 101 | 21.52% | 27.64% |
| At least 3, price matched by Dec 24 | 196 | 21.10% | 25.70% |
| At least 4, price matched across dates | 188 | 18.85% | 23.28% |
| 6, price matched across dates | 30 | 21.30% | 21.38% |
| At least 3, any price or date | 207 | 18.78% | 23.52% |

Gap = absolute Atlas base difference divided by median eligible reference value. The same-day panel includes 15 gaps exceeding 50%; 46 of those 101 stocks have a publisher high over twice the publisher low. Only four sources were available with both price and date matched. Using six providers does not ensure their underlying models or data are independent. Market price is not an observable intrinsic fair value, and a vendor comparison is not a future forecast/backtest. Cross-site agreement does not establish which is accurate. These data do not substantiate commercial claims of pinpoint or best-in-industry valuation accuracy.

The prior statement-data archive had 2,424 comparable figures for 505 listings: 2,414 exact matches, five within tolerance and five materially distinct definitions after selection; selections used comparison inputs for some rows, so agreement is not independent accuracy. 159 records were excluded from that comparison. R87's public reconciliation covers the five distinct cases, without fabricating missing categories.

### Method and source references

- [SEC Financial Statement Data Sets](https://www.sec.gov/data-research/sec-markets-data/financial-statement-data-sets), filed units, dates and statements.
- Aswath Damodaran, [Investment Valuation, chapter 14: Free Cash Flow to Equity Discount Models](https://pages.stern.nyu.edu/~adamodar/pdfiles/valn2ed/ch14.pdf). Full FCFE requires financing flows; CFO less reported capex is a proxy.
- CFA Institute, [Discounted Dividend Valuation](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/discounted-dividend-valuation), [Residual Income Valuation](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/residual-income-valuation) (retained model references).
- Issuer filings and investor releases linked individually in the financial reconciliation; no assumption of a missing reported number.
- [IRS Topic 409](https://www.irs.gov/taxtopics/tc409) and [Publication 550](https://www.irs.gov/publications/p550) for ordinary holding-period and wash-sale review rules. Tax inputs assume ordinary US taxable stock, actual adjusted basis and trade dates; this is not tax eligibility advice.
- [SEC EDGAR data APIs](https://www.sec.gov/search-filings/edgar-application-programming-interfaces) and [developer resources](https://www.sec.gov/about/developer-resources) for bounded primary filing requests. Valid operator contact and shared limiter required.

## Verification executed

| Test | Result |
|---|---|
| Full web application suite | 3,426 passed, 0 failed/skipped/cancelled (249.54 seconds). |
| Finance targeted | 90/90 passed (overlaps full suite). |
| Ask targeted | 134/134 passed (overlaps full suite). |
| Tax, heatmap, deployment focused | Passed focused calculations/guards; included in full suite. |
| Data sample audit | Passed: 995 of 997 frozen historical rows reproduced (2 preexisting exclusions); 25 differences against archived labels (7 development, 18 held out); 3 indicator sample rows have zero computation discrepancies. |
| Final lint / format / TypeScript | Passed: direct ESLint (zero warnings), Prettier and TypeScript route generation/compiler. npm emitted an existing HTTP proxy config advisory; Next build emitted its ESLint plugin configuration advisory (the explicit repository lint passed). |
| PACE and technicals, 664 cached records | 1,328 full PACE/action replays (664 owner, 664 entry); exact web/native parity. 16 indicator measures: 10,612 comparisons passed, 12 appropriately unavailable, 0 failures and 0 web/native parity errors. |
| Browser layouts with local fixture | Passed on the second browser run at 320, 390, 768 and 1366 px; tax six input fields, expected –$215, loss review window, cleared on close, weighted heatmap and no horizontal overflow/page errors. Initial heatmap navigation timeout recorded; successful retry at all widths. Fixture data only; visually inspected screenshots. |
| Web production build and mocked route/API tests | Passed production Next.js build; all 127 built-handler/regression/mock route checks passed (50 baseline, 16 research, 22 EODHD, 5 shared-market, 15 access, 6 billing, 4 options, 2 supplemental Alpaca, 3 owner expiry, 4 congressional route). 107 production traces verified, development fixture source excluded. No live credentials/provider payments. |
| PWA R86.9-to-R87 update/offline | Passed in Chromium on loopback: R86.9 worker controlled page, update prompt accepted, layout ID R87.0, four shortcuts and matching manifests, only icon and offline fallback cached, offline research navigation showed fallback, zero browser exceptions. |
| Native source / asset / project / test fixture checks | Passed: 31 app Swift files, 34 source parses, 269 PNG assets, 11 market routes, six dated sample examples, privacy/orientations, five distribution mock tests. |
| Native runtime / signed app / real device | Not executed: no Swift compiler, Xcode, iOS device or Apple signing in this host. Prepared 76 simulator cases / 540 screenshots; these counts are planned, not executed. |
| Live account / EODHD / Sentisense / AI generation / provider licenses / production billing | Not executed, no authorized protected test run within this handoff. |

Relevant evidence in packaged source: `verification/r87.0` (current logs and summary), `verification/r87` (finance reconciliation and replay), and `verification/r86.9` (historical comparison); native `Review/R87-native-verification.log` and `Review/R87-Native-Feature-Map.md`. Test results are not added together because targeted suites overlap. Where local fixtures or mocked transports were used, that distinction is explicit. No raw proprietary research maps are added to this release.

### Mixed-asset portfolio

Passed both archived-data replays: 19 companion instruments (16 ETFs plus 3 historical crypto pairs), 29,692 daily bars, 6 split events, 19 native JavaScript calculations and 60 matching portfolio chart points. The combined basket used 64 equities, 16 ETFs and the 3 archived crypto pairs (83 instruments, 166 simulated lots). All 83 holdings had priced records, daily changes, grouped holdings, desktop/phone research links and web/native matching contribution calculations; 3 missing-quote cases checked, 224 repriced common dates and 129 matching chart dates. Crypto pairs were from the prior privately archived manifest, not confirmed as current linked holdings. The combined basket is a functional reconstruction using real archived market prices but simulated lot quantities/costs and quote clocks, not live account balances. Files: `portfolio-coverage.json`, `portfolio-companions.json`, `portfolio-combined.json`.

## Remaining commercial release gates

1. Protected staging with dedicated test accounts: same-symbol/session/period/currency parity, authenticated EODHD and Sentisense, account isolation, portfolio coverage, earnings feed and corporate actions. Confirm provider commercial license, quotas and data redistribution rights; no paid calls through a public preview.
2. Configure live AI privately and verify real SEC request access, genuine contact, budget enforcement under concurrency, citations, refusal to invent unsupported claims, and failure recovery. Headlines alone are not full article evidence.
3. Mac: compile both schemes, run native fixtures and iPhone/iPad simulator schedule, review light/dark and Dynamic Type, test on device and verify biometrics, sign-in recovery, signing and actual push. Apple build 58 must be available in App Store Connect.
4. Verify all live onboarding, billing, delivery and rollback procedures in isolated test settings. For accuracy, gather aligned independent source observations with defined market time, accounting basis, universe and forecast horizon; publish missing coverage instead of inferring values. Retain the 21.52% same-day comparison as unresolved divergence until new evidence exists.

Read the separate private deployment instructions. Do not promote or advertise a guarantee solely from these functional checks.
