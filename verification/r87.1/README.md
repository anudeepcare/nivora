# AURYN R87.1 — consolidated private release-candidate verification
**25 December 2026 · Houston, Texas · Web/PWA 1.1.0-rc.4 · iOS 0.22.0 (59)**

## Executive decision

**Private release candidate; not a verified commercial launch.** R87.1 improves the economic rigor of Atlas and fixes the reported mobile interaction and heatmap problems. It does not satisfy the user's all-cohort criterion of materially closer valuation estimates. The same-date comparison remains approximately 22% apart; several other comparison cohorts worsened. No public deployment, repository push, database change, customer account access or App Store upload occurred. The previously retained R87.0 release remains the fallback.

## 1. Financial-model verification, using actual provider data

Reacquired 210 public-company inputs through authorized EODHD access, including financial statements, fiscal estimates, daily history and splits. All 210 matched their archived Dec 24 regular closing anchors; input errors 0. Bulk Fundamentals service returned HTTP 403 (not entitled), so individual authorized fundamentals queries were used. The source statements were normalized using the shipping application parser. The identical Research inputs were used with the unmodified R87.0 and revised R87.1 Atlas algorithms; neither engine receives competitor valuations. Reproduced all four prior published panel medians exactly. Three archived withheld valuations (CRWD, HON, TSLA) remain excluded from published-comparison samples; 207/210 publication coverage both releases.

### Matched agreement versus archived independent estimates

Median absolute relative deviation = median across companies of 100 × |Atlas base / eligible median of independent fair values − 1|. This is agreement, not realized forecast accuracy. The R86.9 reference snapshot is archived; it is **not** a new live scrape of all six sites. Exact same benchmark population and same input prices were used for each old/new pair. The six-publisher panel matches closing prices, but publisher valuation dates differ. The stricter panel requires same-date and matched-price sources and at least three comparable estimates.

| Panel | Pairs | R87.0 gap | R87.1 gap | Change (percentage points) | Closer / wider / unchanged |
|---|---:|---:|---:|---:|---:|
| Six publishers, price-matched | 30 | 21.30% | **14.90%** | −6.40 | 7 / 6 / 17 |
| Strict same-date, same-price | 101 | 21.52% | **21.92%** | +0.40 | 12 / 22 / 67 |
| Four+ price-matched sources | 188 | 18.85% | 20.92% | +2.07 | 24 / 47 / 117 |
| Broad independent panel | 207 | 18.78% | 19.02% | +0.24 | 29 / 46 / 132 |

### Per-publisher agreement, on the exact 30-stock six-publisher set

| Publisher | R87.0 median gap | R87.1 median gap |
|---|---:|---:|
| Alpha Spread | 26.84% | 28.27% |
| Equity Rank | 26.52% | 26.29% |
| GuruFocus | 26.55% | 25.52% |
| Intrinsic Alpha | 34.34% | 35.82% |
| Simply Wall St | 39.99% | 40.14% |
| ValueInvesting.io | 21.90% | 23.85% |

The improvement in the six-publisher median is not a claim that the model improved against all individual publishers. Two individual median comparisons improved and four worsened. Outlier reference denominators can severely skew the mean, so the median is the primary descriptive measure. The comparison is dependent on each service's method, estimates and date; consensus does not establish fair value. Footnte is not used as a calibration target. Google search and AI search summaries are discovery tools, not independent valuation standards.

A fresh spot check confirmed this source-vintage distinction: Equity Rank's Dec 24 Apple close was $345.67 and its current model listing showed $219.53, compared with $219.39 in the archived panel; GuruFocus's Dec 24 intraday Apple commentary quoted the same $302.34 GF Value but an intraday price rather than the closing print. We did not silently replace archived inputs in the paired test. Source: https://www.equity-rank.com/lists/magnificent-7 and https://www.gurufocus.com/news/9270692/aapl-retakes-top-market-cap-as-investors-favor-stability.

### Engine changes
- Fade unusually high observed share issuance instead of perpetuating a single year's rate indefinitely. Maintain a separately disclosed financing stress in the bear case and match the terminal dilution rate to the same per-share formula.
- Account for recurring equity compensation when a confirmed flat/declining share count otherwise conceals the associated economic cost. Avoid adding a second charge when net dilution is already modeled; flag unresolved overlap where material.
- Forecast the stock-compensation cost separately from the capital-spending recovery path. Normalize exceptional historic SBC/revenue margins only where suitable filed history supports it. No ticker rules, competitor values or fit-to-panel coefficients.
- Retain rate sensitivity and uncertainty warnings. The model is a cash-flow proxy, not a complete issuer-specific FCFE or WACC model. Full debt/lease/reinvestment and grant information remains incomplete. Missing or disputed financial evidence is not invented.

Sources consulted: Aswath Damodaran, [Free cash flow discussion](https://pages.stern.nyu.edu/~adamodar/pdfiles/blog/FreeCF.pdf), [Equity options valuation notes](https://pages.stern.nyu.edu/~adamodar/pdfiles/eqnotes/valopt.pdf), [terminal value and reinvestment](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/valquestions/termvalueexreturns.htm); [CFA Institute free cash flow valuation](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/free-cash-flow-valuation); [Morgan Stanley Counterpoint Global, Stock-Based Compensation](https://www.morganstanley.com/im/publication/insights/articles/article_stockbasedcompensation.pdf). Publisher documentation: [GuruFocus GF Value](https://www.gurufocus.com/term/gf-value), [Simply Wall St valuation](https://support.simplywall.st/hc/en-us/articles/4751563581071-Understanding-the-Valuation-section-in-the-company-report), [Alpha Spread DCF](https://www.alphaspread.com/dcf-value-calculator).

### Calculation and publication parity
- All 210/210 raw Atlas results, publication decisions, displayed scenarios and latest financial periods matched the synchronized iOS calculation bundle exactly.
- 209 valid FCF identities, one unavailable, zero invalid. 82 records' scenario values changed; 15 additional cases labeled high sensitivity (168 → 183 raw model records).
- APP base $458.68 → $442.01; CRDO $105.13 → $116.97; META $675.43 → $499.26. META's wide change is not a typo: its cash proxy falls substantially after recognizing economic compensation while the earnings model remains unchanged; high sensitivity is retained. This is not proof of a truer price.
- 28/28 focused valuation tests passed, 7 new. Same shared engine generated into iOS, regeneration idempotent. 
- Full per-symbol paired model output, individual publisher summary and calculation audit are in Web/PWA `verification/r87.1/valuation-comparison.json`, `financial-parity.json`, and `valuation.md`. Private raw provider payloads and the user's archived full research report are intentionally not distributed inside the source archives. Reproduction helper: `scripts/compare-r871-valuation.mjs`; it requires the original private input snapshot and prepared provider data.

## 2. Mobile UX and features

### Web/PWA
- Compact single-line mobile Research navigation: Overview, Pace, Valuation + labeled Sections picker; remaining sections still available. No three-dot menu, giant three-row tab block or clipped arrow.
- Sector filter replaces clipped chip strips on phones; concise 2/3-column heatmap tiles rather than oversized single-company blocks. Wider desktop navigation and proportional cards kept.
- Use exact adjacent scheduled closing bars when the expired after-hours observation lacks a comparable previous close. Separate crypto observations from equity dates; no stale-as-current or unavailable-as-zero treatment. Missing bars remain explicitly unavailable.
- 210/210 exact close reconstruction after withdrawing the quote, all 210 daily percentage changes within 0.0000001 percentage points of the original same-source observation. This is a same-source consistency test, not an independently verified market price.
- Browser renders used **synthetic** preview data. No horizontal overflow at 320, 355, 390, 430, 570, 768 and 1366px for Research; no overflow in Watchlist/Portfolio heatmaps at 320, 390, 580, 768 and 1366px. Phone research navigation height 50px. Active section navigation inspected. 77/77 focused tests passed. A 100-tile synthetic fixture retained names with an explicit missing value.

### iPhone/iPad
- Six featured investor discovery entries now match web (Berkshire, Pershing Square, Duquesne, Appaloosa, Himalaya, Coatue). Lookup uses actual returned filing identity; ambiguous matches require selection. No hardcoded holdings or fabricated CIKs.
- Compact Research and Screener shortcuts; Portfolio's Manage/History/Balances and Plan & tax menu replace oversized repeated tiles. Monthly plan and tax scenario retained.
- Dense heatmaps fall back to labeled equal-size ranked tiles when weighted tiles cannot be legible; show the underlying observation list and explicit unavailable state. Privacy masking and separate asset-session rules retained.
- 34 Swift source/fixture files parsed; native project references, resources, scheme configuration, 269 PNG assets, six alias mappings and five simulated distribution fixtures passed source/static checks. A real signed SwiftUI binary and iPhone/iPad simulator/device visual checks require Xcode on macOS, which was unavailable here. The 540 captures and 76 native test specifications previously prepared are **not executed device tests**.

The user's original watchlist snapshot and screenshots' exact live after-hours feed were not available. Native runtime data completeness cannot be proven by static Swift checks. Desktop was preserved rather than redesigned.

## 3. Full release checks
| Check | Actual result |
|---|---|
| Node dependency install | Passed; 200 packages installed |
| Data integrity audit | Passed |
| ESLint, Prettier, TypeScript | All passed |
| Complete web test suite | **3,442 / 3,442 passed**, zero failures/skips (rerun after replacing obsolete no-picker source assertion with a responsive navigation contract) |
| Production Next.js build | Passed, 80/80 static pages generated; nonblocking warning that the Next-specific ESLint plugin is not in the custom lint configuration |
| All built-route API checks | **127 / 127 passed**, mocked provider and identity transports; 107 production file traces checked, development fixtures excluded |
| PWA lifecycle and cache checks | 6/6 focused tests passed; release metadata and offline cache version consistent |
| Native local JavaScript model fixtures | Passed all fixture groups including six offline company examples, valuation, chart, PACE, DCA and projection parity |
| Native Xcode project/static checks | Passed; Swift compiler/runtime absent, simulator and device verification not performed |

Final logs reside in `verification/r87.1/` (web) and `Review/R871-*.log` (native). A checksum manifest in each source ZIP lets the owner independently check archive contents. Browser screenshots in `verification/r87.1/screens/` are illustrative fixture previews, not connected-account screenshots.

## 4. Commercial acceptance gate

Do not launch R87.1's revised Atlas as universally more accurate. The strict panel regressed, and independent values are model estimates. To establish predictive performance instead of consensus proximity, use vintage-controlled outcomes, independently sourced fundamentals, and out-of-sample realized fundamentals/longer-horizon returns with published uncertainty calibration. This is separate from the requested no-hardcoding competitor comparison. Verify issuer-specific risk, net borrowing, lease obligations, return on invested capital/reinvestment, grant-level equity compensation and per-share model inputs before replacing the current model with broader assumptions.

Before commercial promotion, run the production deployment guide in a protected environment, verify provider commercial-display rights and usage limits, account isolation and sign-in, billing, actual provider availability, Ask AURYN external evidence, installed PWA update on iOS, and Xcode builds/real UI on both device families. The R87.1 change list does not claim a new review of every site's feature or all earlier 664-stock/portfolio acceptance checks. Prior R87.0 historical reports are historical only. No credentials, user portfolio exports, raw financial datasets, build caches or private Git metadata are included in these archives.
