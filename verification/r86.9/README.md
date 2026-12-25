# AURYN R86.9 · Private candidate

December 25, 2026 · Web and PWA 1.1.0-rc.2 · iOS 0.22.0 (57)

Use the matching web API with the included iOS calculator. This is an internal release candidate. No hosted app, account or store listing was changed. The interface identifier is `auryn-studio-20261225-hotfix9-r86-9`.

## What the comparisons show

The comparison uses 1,156 saved site valuations of 210 companies across nine publishers. The reference for each stock is the median of the eligible site values. Its gap is 100 times the absolute difference between the Atlas base and that median, divided by that median. Only published pairs enter each comparison. The app never takes these estimates as inputs. These are differences between models and do not establish investment or forecast accuracy.

| Matched observations | Pairs | R86.8 median | R86.9 median | R86.8 mean | R86.9 mean | Closer / wider / unchanged |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| At least three, same date and price | 101 | 20.90% | 21.52% | 28.13% | 27.64% | 47 / 24 / 30 |
| At least three, price matched by December 24 | 196 | 21.09% | 21.10% | 25.98% | 25.70% | 84 / 51 / 61 |
| At least four, price matched across dates | 188 | 20.10% | 18.85% | 23.58% | 23.28% | 86 / 47 / 55 |
| Six, price matched across dates | 30 | 18.67% | 21.30% | 21.25% | 21.38% | 12 / 10 / 8 |
| At least three, any price or date | 207 | 19.08% | 18.78% | 23.73% | 23.52% | 80 / 58 / 69 |

The same-day median was 20.89539% in R86.7 and 20.89579% in R86.8. The same observation occupied the middle rank. R86.8 mostly changed presentation, timing and coverage safeguards. In R86.9 a different company occupies the middle rank. Fifteen same-day gaps still exceed 50%. The six-site panel includes later reports for every stock and some undated snapshots. Four sources is the maximum matching both price and day. The new release narrowed the mean gap on the largest samples but the evidence does not support a claim of industry leadership.

For 46 of the 101 same-day stocks, the highest site value exceeded twice the lowest. Atlas landed within the observed site range for 61 stocks, up from 59. In 10,000 paired resamples with replacement, the central 95% of median changes ran from −2.91 to +2.41 percentage points. Both directions were plausible within this sample. This sensitivity analysis does not address shared data providers or selection bias. See `sample-stability.json`.

The files `summary.json`, `effects-report.json` and `head-to-head.json` show aggregate comparisons. In the effects file, raw means the full release and feed means statement changes only. Timing, sales, book and dps each remove the named change in isolation. Removing dividends also disables the book projection. All tests used the same records. Selection and interaction effects limit generalization. The separate research report provides per-company observations and source links.

## Statement selection

We replayed 664 saved records with December 24 closes. The saved sample included 64 portfolio-linked symbols and 600 others. It does not confirm current ownership. The latest-quarter screen matched 505 listings and compared 2,424 figures. Missing provider data, period alignment and currency constraints excluded 159. All five fields were available for 407. A difference must exceed the larger of $1 million and 1% of the larger magnitude to count as material.

- The original feeds matched exactly on 2,403 measures. Five more were within tolerance. Sixteen material differences spanned 13 companies.
- Nine figures now use the corroborated quarterly statement basis. Six are isolated operating-income selections. One reconciled parent-income block supplies the other three. Two cash-flow estimates infer spending using the investing statement and cash-flow arithmetic.
- One bank revenue difference and four spending differences remain distinct. The information buttons on Financials explain the basis and show the original values. The interest calculation requires a signed, dated interest-income reconciliation. The residual is never automatically labeled a credit provision. A narrower spending definition is shown separately.
- After selection, 2,414 rows agree exactly, five more are within tolerance and five retain materially different definitions. Eleven selections use the comparison feed directly or through arithmetic, so the increase in agreement cannot measure independent accuracy.
- Live selection depends on the existing licensed quarterly packet and validation rules. Exports and live responses can have different fields. No new automatic quarterly bulk lookup was added. See `feed-totals.json`.

## Atlas

No ticker lookup, external fair value, target or headline enters the new model rules. Historical, dated prices remain inputs to multiple estimates. These are modeling choices with uncertainty.

- The earnings exit estimate includes the present value of interim distributions in 249 published cases. The annual proxy requires a recent US dollar observation, two comparable years of payments, earnings coverage, a compatible share basis and a cash-paid cross-check within 15%. It uses the lower supported amount, capped at scenario earnings. The cash-flow approach already represents distributable cash.
- For 187 published estimates the prior comparable year showed four contiguous, reconciled quarters with each quarter contributing 10–40% of annual sales and operating cash. For sales changes within 40% the model discounts the entire stream at midyear, including the continuing value. The prior period prevents a change in the latest cash observation from switching the timing rule.
- In 189 published estimates the revenue forecast is interpolated from two comparable fiscal years to one year after the last statement. Trailing and projected rates each have a 25% limit in either direction. Their growth factors are combined with equal logarithmic weights. Range, contraction and rapid-growth safeguards remain. These choices can understate rapid recoveries.
- Seven financial companies meet the historical book and distribution requirements. Their earnings exit is combined with a projected book estimate using equal log weights. The book multiple is the median of four to eight consecutive post-report closes. Constant shares, payout, no unreported stub earnings and no other comprehensive income are assumptions. For 57 financials a separate residual-income sensitivity fades excess return over ten years. It never sets the published base. Capital requirements remain unmodeled.
- Of 664 snapshots, 500 had a publishable estimate. Six more had a numerical result outside the publication rules. The other 158 lacked a qualifying model. Of the 500 published estimates, 378 are high sensitivity. This prevents the valuation itself from confirming an entry.

## Ask AURYN

The one-question **Check web sources** option requests issuer-tagged records through the existing licensed EODHD feed. It can show up to three dated publisher headlines from 14 days and two SEC filing records from 180 days for the primary stock. The lookup sends the ticker and fixed query parameters. Multiple-company stories also require issuer evidence in the headline. Source links are screened and never fetched by the model. News and filing metadata support claims about publication only. A failed lookup or an unsupported claim must not turn into an invented event.

The matching API uses the publication-checked Atlas base and scenarios alongside dated financials. Entitlements, online consent, rate limits and existing AI budget checks still apply. Online synthesis sends the question, ticker, bounded previous questions and public evidence to the configured AI provider. Market data requests may consume provider credits. Ask is not an unrestricted search engine. Generation and review can both make mistakes.

## Verification and remaining work

All 3,404 application tests passed. The final source explanations were also checked with 98 focused tests and the 13 affected issuers. The same 16 input pairs, treatment decisions and numerical results were preserved. The web production build and local API checks passed with test transports. The PWA updated from the R86.8 service worker, reloaded the new layout and opened its offline fallback. The offline cache contained the icon and fallback page only. An offline Chromium review covered the private report at 320, 390 and 1360 pixels. All 1,328 populated valuation renders and both ownership modes on 664 stocks passed.

Shared web and iOS JavaScript calculations were checked on the same saved records, including renamed symbols. There were 1,836 cash shocks across 306 eligible names and 1,830 comparisons with both results publishable. There were no reversals or lost methods. For 16 technical measures, 10,612 comparisons passed, 12 were unavailable and there were no calculator mismatches. These are functional checks. No future-return backtest was used.

An EODHD sample supplied 36 news records for three public tickers and one quarterly filing record. The application filter retained nine headlines and the filing. No live generation or authenticated production requests were performed. Verify the hosted provider permissions and quotas, model responses and fallbacks in protected staging. The native calculator runs in JavaScript here. Swift parsing and static project checks cannot substitute for an Xcode build, Simulator and device runs. No App Store submission or remote deployment is included.

Run the private checks with Node 24 after installing dependencies. Use trusted bundles and private disjoint Research maps only.

```sh
npm ci
npm test
npm run build
node --experimental-strip-types verification/r86.6/check-shocks.mjs /path/to/Auryn/Calculations.js /path/to/research.json
node --experimental-strip-types verification/r86.6/decision-gates.mjs /path/to/Auryn/Calculations.js /path/to/research.json
node --experimental-strip-types verification/r86.7/check-indicators.mjs /path/to/Auryn/Calculations.js /path/to/research.json
```

## Method references

- [CFA Institute on dividends and exit value](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/discounted-dividend-valuation)
- [CFA Institute on residual income](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/residual-income-valuation)
- [Damodaran on financial firms](https://pages.stern.nyu.edu/~adamodar/pdfiles/papers/finfirm09.pdf)
- [Wall Street Prep on midyear discounting](https://www.wallstreetprep.com/knowledge/mid-year-convention/)
