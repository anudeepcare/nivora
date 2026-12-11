# AURYN readability preview

This source bundle uses the existing illustrative data for desktop and phone review. Account writes and live provider calls are disabled in fixture mode. The release marker is `auryn-studio-20261211` and the starting build is `cf59d29`.

## Open the working app

Extract the ZIP, open a terminal in the folder containing package.json and run the following commands with Node 24.

```sh
npm ci
AURYN_ENABLE_PREVIEW=true npm run dev -- --hostname 127.0.0.1 --port 3000
```

Open http://127.0.0.1:3000/preview/overview and use the app navigation. Research, Watchlist, Screener and Portfolio use the regular application components. To try the monthly history, open http://127.0.0.1:3000/preview/research/APP?tab=Pace. The public home and sign-in are at / and /login. Stop the preview with Control-C.

## Review the changes

- In Research, type **a** and select the last result over the saved companies. Try Arrow Down, Enter and Escape.
- On phones, select a company in News, open Following and return to News to see the selected company. In Today, open **Compare contributions** or **Market radar**. On a phone, select a view from **More in Today**. Select **More in Today** again to close it.
- In Watchlist, compare the move and timestamp, then read or expand the condition for the same company.
- In Portfolio, compare unrealized return against recorded cost. Holdings history uses current holdings at historical prices and requires a valid price series.
- In Screener, add and remove the second condition. In Research, switch the estimates view or select a historical Pace month.
- In the static visual preview, review the desktop and phone captures side by side. Fixture data is incomplete for some feeds. Coverage and availability messages are displayed where applicable.

## Source verification

The complete source is at the root of this ZIP. SOURCE-SNAPSHOT-MANIFEST.sha256 covers the application files. AURYN-CHANGES.patch contains the changes against the preceding refined source. The ZIP additionally includes both offline Pace test fixtures under verification/. In a checkout of the matching starting build, `git apply --check /path/to/AURYN-CHANGES.patch` will verify applicability without modifying the checkout.
