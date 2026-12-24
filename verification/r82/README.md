# AURYN Web and PWA · R82 private review

December 24, 2026 · [Screen gallery](screens.html) · [Changes](changes.tsv) · [R81 design comparison](../r81/screens.html)

The private R81 source ZIP had SHA-256 `0e605938f0fb90f07b8f388ad85481c03efd4bad6039e2626b99695d7e483666`. This release retains the R80 to R81 redesign. All servers ran on loopback. No deployment, GitHub push, native app change, paid market request or live account change took place.

## Reading the numbers

**Atlas** calculates scenarios inside AURYN. The earnings method discounts the next eligible fiscal EPS cases multiplied by historical P/E percentiles. It needs at least four distinct qualified post-report observations and resets the sample after a trailing loss. The inputs view identifies stress assumptions for missing bounds. A separate cash-flow method uses operating evidence where it qualifies. The label and information button identify the method in use.

**Analyst targets** use one dated range. EODHD supplies the primary fundamentals, quote and price history. A complete EODHD AnalystRatings range can qualify directly. The SentiSense consensus adapter can supply one complete alternative range after listing, timestamp, currency and ordering checks. AURYN never fills one provider’s missing low or high with another provider's estimate. Some observations contain only a mean. An analyst range cannot create an Atlas verdict.

**Pace** measures a separate entry decision. A provisional zone may differ from the completed zone. Deep declines have additional trend, business and valuation checks. Overview now identifies a missing condition for recovery or a valuation block. In a reproducible P4 test, the model indicated undervaluation while the close remained below the 200-session average. The NFLX screenshot alone cannot identify which condition failed. The rules have no target frequency for Buy.

**Publication policy** puts an Atlas base outside 0.25× to 2.5× the dated reference under review. The original cases remain accessible in the details. If there is a complete eligible analyst range, the main display labels it separately. Otherwise the review stays visible. Automatic conditional projections also exclude base values above 3× the reference. An explicitly selected earnings experiment can still show sensitivity. These are display safeguards. They do not correct the raw estimates or establish forecast accuracy. A return above 100% can be arithmetically valid.

## Screenshot regressions

These are transcriptions used in isolated tests with simulated provider metadata. They never populate the product. The comparison screen shows analyst consensus, which differs from both products’ independent models. All prices below are USD per share.

| Ticker | Dated close | AURYN base in example | Other screen's analyst mean | R82 behavior with the supplied numbers |
| --- | ---: | ---: | ---: | --- |
| MU | 771.03 | 3,363.38 | 1,287.37 | Atlas under review |
| CRDO | 96.99 | 390.03 | 197.01 | Atlas under review. Analyst mean implies +103.1% |
| CBRS | 130.30 | 897.64 conditional | 197.29 | Exclude extreme automatic earnings scenario |
| GOOGL | 289.42 | 326.72 | 391.76 | Keep eligible Atlas and analyst estimates distinct |
| MP | 40.08 | 5.00 | 62.94 | Atlas under review |
| KTOS | 33.90 | 52.44 | 70.88 | Keep eligible Atlas. Analyst mean implies +109.1% |

The MP archive uses the earlier December 22 close of $40.83. Its FY 2027 EPS of about $0.28 and median historical P/E of about 19.9× from six observations gave a discounted base of $4.9974 at 10%. The archive also contains a separate analyst mean of $62.9375. Rounding and the time difference matter when comparing those screens. MU, CRDO and CBRS still require their matching raw forecasts, split records, statements and complete histories to determine why their original inputs were so large.

## Evidence and limitations

| Check | Result |
| --- | --- |
| [Automated suite](tests.txt) | 3,245 passed, 0 failed, 0 skipped. Type checking, standalone lint, formatting, production build and [API suite](api-checks.txt) passed. Next reported a missing ESLint plugin warning. 80 static pages generated and 107 production file traces checked. |
| [Routes](routes.json) | 40 public, preview and error paths at 320, 402, 820 and 1,440 CSS px. 160/160 passed the response, content, overflow, repeated stock summary and browser exception checks. The expected 404 is included. [97 route handlers](handlers.csv) inventoried separately. This inventory does not execute every endpoint. |
| [Populated UI](visual-checks.txt) | [Interaction checks](mobile-checks.txt) cover all nine Research tabs, selection, sorting, holdings actions, search, quote expansion and focus return in Chromium. Overview and Valuation agreed on the sampled APP cases at 320, 402 and 1,440 px. The visual log samples the first characters of dialog text. |
| [PWA](worker-checks.txt) | The R81 worker updated to R82 through the prompt and served the offline fallback in local Chromium. Real iPhone installation, WebKit, system text scaling, the on-screen keyboard and external notifications remain untested. |
| [Archived stock checks](stocks.json) | 50 saved December 23 summaries. Identity, daily change, reference, analyst return, FCF, publication and isolated scenario component checks passed for all 50. 26 had saved Atlas cases. All 26 passed order and return arithmetic. 23 were retained and MP, NVDA and SE went to review. 24 had no archived cases. Pace level bounds passed on 49 and comparisons on 48 where available. |
| [Pace technical checks](technical-checks.json) | The frozen V7 classifier reproduced 995 saved outputs. Two rows lacked features. Agreement with reference labels in the held-out split was 205/223 (91.9%). There were 7 differences in the 772 development rows. Three historical price series passed the available indicator comparisons. Each lacked sufficient history for a 200-week weighted average. |

The 50 summaries lack the complete time series, statements and analyst bounds needed for a full model replay. **Two saved discrepancies remain open.** NFLX has $63.20 for the quote prior and $63.22 for the settled reference. META has $840.8834 for the snapshot target and $841.3071 for consensus. Pair provider observations by timestamp and price basis before reconciling them. Neither value was overwritten.

## Local assessment

| Area | Score | Remaining work |
| --- | ---: | --- |
| Desktop UX | 8.8/10 | Clearer pricing and case labels. Dense financial grids still need horizontal navigation at smaller widths. |
| Mobile web and PWA UX | 8.7/10 | The repaired holdings layout and logo remain readable on narrow screens. Validate on an installed iPhone. |
| Tested functionality | 8.7/10 | Strong local test coverage. Connected data refresh, real billing, authentication and brokerage sync remain unverified. |
| Live accuracy | Unrated | No fresh matched provider responses. The historical label check does not measure trading outcomes. There is no comparable verified 7.8 baseline or evidence to award 9.5. |

Scores are reviewer judgments for the tested screens. They are separate from test pass rates.

## Repeating the audit

Use Node 24 and the [root instructions](../../README.md). The offline audit accepts a normalized AURYN Research record, an array or a symbol map. Convert raw provider responses through the application adapters first. Never include secrets, cookies, account details or private holdings. Run from the extracted project root.

```sh
node --experimental-transform-types scripts/audit-r82.mjs --file /private/path/research.json
```

Optional connected reads require an authorized private local environment with EODHD_API_KEY and SENTISENSE_API_KEY. They may consume credits. The first command selects MU, CRDO, CBRS, GOOGL, MP, KTOS and NFLX. The second selects the 50 archived symbols. Keep the generated JSON private.

```sh
node --experimental-transform-types --env-file=.env.local scripts/audit-r82.mjs --live --examples
node --experimental-transform-types --env-file=.env.local scripts/audit-r82.mjs --live --all
```

The local browser harness exports `checkRoutes(browser, port)` from [route-smoke.mjs](route-smoke.mjs). Supply a Playwright Chromium browser and the loopback port of the development preview. The harness blocks off-origin requests. [R81 mobile interactions](../r81/mobile-smoke.mjs) cover the earlier design.

## Logo provenance

Company icons cached for the identified listings came from [Cerebras](https://cdn.sanity.io/images/e4qjo92p/production/e7a55ae5ab7e2c4fdfd4e66a51f628d1f2f44207-967x967.png?w=512&h=512&fit=max&auto=format), [Forgent Power](https://cdn.prod.website-files.com/6893778635b6c37b503a3335/68af128819f6868af25e6e8d_Group%202896.png), [Credo](https://credosemi.com/wp-content/uploads/favicon.png), [MP Materials](https://mpmaterials.com/favicon.ico) and [Kratos](https://www.kratosdefense.com/wp-content/uploads/2025/05/favicon.png). Other listings can use an approved provider image or a ticker fallback if an image is missing or cannot be verified.
