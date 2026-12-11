# AURYN desktop and phone review

This is the complete application source. It contains the unchanged research engines and the revised public and signed-in interfaces. The app uses its existing test data for local design review.

## Run the interactive preview on your Mac

Use Node 24. In the extracted folder that contains package.json, run these commands. No Vercel account, hosted environment or provider credentials are required for fixture mode.

```sh
npm ci
AURYN_ENABLE_PREVIEW=true npm run dev -- --hostname 127.0.0.1 --port 3000
```

Open http://127.0.0.1:3000/preview/overview. Use the main navigation to open Watchlist, Portfolio, Screener and Research. Open http://127.0.0.1:3000/preview/research/APP?tab=Pace or choose Technicals. Tap or click a chart and use Show latest to reset the reading. Use the browser's responsive view to try phone widths. Account actions and paid feeds are disabled in the fixture preview. Sign-in and registration are available at /login and /login?mode=signup. Stop the local server with Control-C.

## Check exactly which layout you are viewing

This release is `auryn-finish-20261211`. Visit /auryn-release.json on the same origin as the page. The application sends this file with Cache-Control: no-store. It identifies the layout edition. The exact Git commit is available in the Vercel deployment details, and in the preview footer when Vercel supplies the public preview variables. A market quote date identifies an observation. It cannot establish which app version is running.

## If you later choose to push to your existing preprod branch

The ZIP also includes AURYN-CHANGES.patch. It applies the redesign from this bundle to the existing branch and keeps the rest of your checkout intact. The commands below assume you unzipped the bundle into a folder called AURYN-Refined-Full-Source in Downloads. Update that path if you extracted it elsewhere.

From your existing repository, run the following. If the first command lists unrelated work, save it before applying the patch. If the check reports a conflict, stop and review it before committing.

```sh
git status --short
git switch preprod
git pull --ff-only origin preprod
PATCH="$HOME/Downloads/AURYN-Refined-Full-Source/AURYN-CHANGES.patch"
git apply --check "$PATCH" && git apply --index "$PATCH"
git diff --cached --stat
```

When you are ready to update preprod, run the build and push the reviewed changes.

```sh
npm ci && npm run build
git commit -m "Refine Today, account themes and workspace density" && git push origin preprod
git rev-parse --short=7 HEAD
```

Open the existing Vercel project and choose Deployments. Find the Ready deployment for preprod with the same commit printed by Git. Open that deployment and check /auryn-release.json. Repeat that check on your usual preprod branch URL. Both should report auryn-finish-20261211. An old deployment-specific URL will keep showing its own build. If the commit matches and the release marker is present on the usual URL, look for the compact Week ahead and Research tools controls at the bottom of Today. Quarterly results appears when comparisons are available. Open any control to expand its full content. A fresh browser profile opens the public homepage, login, registration and password recovery in light mode even when the device prefers dark. Previously saved theme choices are respected.

Vercel's guide is at https://vercel.com/docs/deployments/generated-urls.

## Verification scope

The layout update is based on preprod commit 0c5f791. The app includes automated checks for the public landing theme, chart inspection and branding. The separate historical Pace calibration suite depends on external benchmark files that are not included in the source snapshot. Live providers, real account actions, billing and private administrator functions were not exercised in the local fixture review.
