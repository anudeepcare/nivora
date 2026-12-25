# AURYN R86.5 · Private verification

Web, installed PWA, API and companion iOS 0.22.0 build 53. The code has not been deployed. Use the paired client and API together. No brokerage access, external account creation, trades, push delivery, App Store submission or tax filing occurred.

## What changed

- Responses, workspace cache, session restoration and device comparisons now follow the signed-in account. Existing unowned local comparison history remains on the device and is ignored. Native requests check the authenticated UUID and session generation. Balances, quotes, ledger and monthly plan calculations reject superseded results.
- The monthly plan combines all fractional lots for one security before rounding the value to cents. Price aliases are resolved by usable timestamp. Conflicts at the same timestamp block use. A draft must still have usable prices and belong to the current session at export.
- The web operating model tests company cash tax rates five percentage points above and below the entered rate within the supported range. It shows first-year after-tax operating profit and modeled equity per share. This does not calculate brokerage tax lots or personal tax liability. Both operating workbenches use the dated price selector, separately from the editable funding assumptions.
- Atlas and fundamental trends share report availability rules. A period-end placeholder needs a later matching issuer filing. Broken quarter sequences cannot qualify pre-gap P/E history. Missing nearer EPS cannot be replaced with later profits. Recent splits with insufficient comparable observations and opposing EPS signs on the same reporting date trigger extra review.

## Cash-flow policy

A fresh annual sales pair requires at least three analysts in each year, comparable fiscal dates and currencies, and consistent bounds. When complete low and high ranges exist, Atlas checks whether even next year's high compared with the earlier low supports the positive historical growth assumption. A lower ceiling constrains growth. A negative ceiling applies once, limited to a 25% decline, then growth fades from zero. The faster path remains in the bull case. This is a modeling assumption, not a probability bound.

Eligibility for blending is fixed before the sales check. Earnings alone set the range if the original base methods differ by more than 2.5 times. Otherwise each qualifying method receives half. Moving across the agreement threshold, changing the valuation band or reducing the blended estimate by more than 10% triggers extra review. A separate stress calculation can show a lower median margin from three to five prior non-overlapping fiscal years, including losses, with one year of declining sales. No website value or ticker selects a method.

## Checks and limitations

The 3,343-test run completed without failures. The focused ten-case regression file also passed separately. The final Next.js build, API tests, production isolation checks, formatting and lint passed. Local Chromium upgraded the R86.4 worker, verified four shortcuts and both manifests, and opened the offline screen. The worker cache held the icon and offline page. Synthetic account tests and local monthly-plan interactions used no live accounts.

Using saved December 24 research for 664 equities, the web implementation and iOS JavaScript bundle agreed on scenarios, methods, reasons, status and discount rates under Node. 501 had published Atlas cases. The remainder are unavailable or withheld. There were 44 additional sensitivity warnings. The public comparison subset includes 207 raw estimates and 205 published values. Data dates can differ between feeds. In particular, the [FedEx transition filing](https://www.sec.gov/Archives/edgar/data/1048911/000104891126000108/fedexrecastexhibit991.htm) documents the change in reporting calendar. The August period in the saved provider feed remains unreconciled. Review that issuer before relying on TTM figures. A difference between valuation models is not a forecast error rate.

The native project, resources, syntax and offline engine were checked. Apple build tools were unavailable. A signed build, physical device, VoiceOver, installed PWA, real session transitions and push delivery require separate verification before rollout.

## Repeat the local checks

After installing web dependencies, run these commands from the web root. Supply the paired native file path. The allocation check compares 2,000 deterministic scenarios with a separate cent-by-cent calculation, split-lot invariance, order invariance and the bundled iOS implementation. The research check accepts a private JSON map from ticker to Research payload. No private research packets or customer portfolios are included.

```sh
node --experimental-strip-types --test tests/r865-guards.test.mjs tests/account-session-isolation.test.mjs tests/monthly-allocation.test.mjs
node verification/r86.5/verify-allocation.mjs ../ios/Auryn/Calculations.js
node verification/r86.5/verify-research.mjs ../ios/Auryn/Calculations.js /path/to/research.json
```
