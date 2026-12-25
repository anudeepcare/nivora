# AURYN Web and PWA · R87.1

Private source for local review, 25 December 2026. This package uses the app root directly. The layout identifier in `public/auryn-release.json` is `auryn-studio-20261225-r87-1`. Earlier release notes and audit files in this repository describe their original builds. No hosted environment or native app has been changed.

## R87.1

Read the [consolidated verification report](verification/r87.1/README.md) and [production deployment instructions](R87.1-DEPLOYMENT.md). Use the matching API with iOS build 59. Historical reports (including R86.9) apply to their original snapshots only.

## Private build

Open the [R86.3 connected-provider audit](verification/r86.3/README.md). R86.3 screenshots are in `verification/r86.3/screens`. Older review folders may reference historical screenshots omitted from the compact ZIP. Verify the extracted files before installing packages with `shasum -a 256 -c R87.1-SHA256.txt` on macOS or `sha256sum -c R87.1-SHA256.txt` on Linux.

## See the workspace

The R86 screenshots use local demo data. Provider checks use separate stored observations.

The company summary shows the range once. The marker and distance from the high share the same completed daily prices. Use the arrow for other available facts and the information icons for calculation details, assumptions and dates. The main research rail uses a stronger selection fill than local filters. Account comparisons, custom watchlist conditions and research notes remain available on demand.

A browser that is already running an older installed copy needs to load the new deployment first. After saving any edits, choose **Update & reload** when prompted. Check the release at `/auryn-release.json` on the same host.

Use Node 24.x and run these commands in the extracted project root on macOS or Linux.

```sh
npm ci
AURYN_ENABLE_PREVIEW=true npm run dev -- --hostname 127.0.0.1
```

Open [APP research](http://127.0.0.1:3000/preview/research/APP) to see Pace and the three Atlas estimates. Try [IREN](http://127.0.0.1:3000/preview/research/IREN) to see how the interface handles gaps in the sample. Choose a move such as ±20%, then open Valuation. Both views retain that assumption. Prices and financials in local preview are illustrative. The preview disables account actions and connected feeds.

The [portfolio](http://127.0.0.1:3000/preview/portfolio) contains **Tax scenarios**, a manual stock lot calculator; the [heatmap](http://127.0.0.1:3000/preview/research?view=heatmap) and [public home page](http://127.0.0.1:3000/) use the same local server. Turn preview off for connected use. See [environment setup](ENVIRONMENTS.md) for authentication, server access and account separation. No credentials are packaged.

## Local value comparison

Open Research → Valuation to compare another per-share estimate in the same currency with Atlas. This never changes the model or your Pace decision. The Next four quarters panel shows independent estimates from the reported series where the history is adequate. The data and the method for every figure are available under its information button. This update adds no forecast API calls.

## What the cases mean

Overview and Valuation share the same case selection. Read the label above the three values.

1. **Atlas fair value** uses qualified earnings or cash-flow inputs. Sales scenarios use reported revenue and share history, are marked high sensitivity and cannot authorize an entry. A base below 0.25× or above 2.5× the reference price goes to review. The info button keeps the underlying numbers visible for inspection.
2. **Analyst price targets** show a complete low, mean and high from one dated source when no eligible Atlas range is available. They cannot change the Pace decision.
3. **Conditional earnings or revenue scenarios** stress fiscal estimates when no complete range qualifies. A flagged Atlas case stays under review. Automatic conditional projections exclude base values over 3× the reference.
4. **Price what-if** illustrates a selected percentage change against an eligible reference. Missing or incompatible inputs can leave a view without dollar estimates.

The three columns never mix individual values from different methods. A preliminary contract announcement does not automatically become revenue or free cash flow. For funding-intensive businesses, EV/revenue stress alone cannot establish intrinsic value. See [model notes](verification/r74/model-notes.md).

## Verify the release

```sh
npm run audit:data
npm run lint
npm run format:check
node --experimental-strip-types --test --test-concurrency=5 tests/*.test.mjs
npm run typecheck
npm run build
npm run test:api
node --experimental-strip-types scripts/verify-r82.mjs
node --experimental-transform-types scripts/audit-r82.mjs
```

The [R86.3 audit](verification/r86.3/README.md) and [historical R82 review](verification/r82/README.md) distinguish local samples, archived checks and optional connected testing. The last command produces a private diagnostic report in the current directory. Exclude that report and all credentials from any redistributed copy.

---

## Historical project notes

# AURYN Web 22

**Before deployment** · [Set production and staging variables](ENVIRONMENTS.md) · [Configure account deletion](ACCOUNT-DELETION.md) · [iOS release checklist](APP-STORE.md)

Set AURYN_ENVIRONMENT separately for Vercel Production and Preview. Hosted builds require a matching Supabase project, its public key and a server-side service key. Keep staging disconnected from production data. This is the standalone web root or `apps/web` in the private workspace. Use a single private repository for changes. Release 22 updates the automatic quote interval to two minutes during scheduled market windows or for saved /USD pairs and 15 minutes otherwise. A user's manual preference can override the web portfolio schedule.

[Set up portfolio alerts and prepare for TestFlight](AURYN-Launch-22.md)

[Release 22 handoff](START-HERE.md) · [Test delivery](TEST-ALERTS.md)

Private source, paired with Native 22. The project is at the ZIP root. Existing pilots should follow the upgrade steps in [the setup guide](ALERTS.md). The paired native project uses the same v8 growth-review behavior. Do not reapply the historical model patch or reinstall the notification migration on an existing pilot. Earlier release notes describe previous versions.

## Run and verify
Use Node 24.x (`.nvmrc` and CI agree), then `npm ci`, `npm test`, `npm run typecheck`, `npm run build`. `npm run test:api` exercises controlled API fixtures. Live-provider, production-account and physical-device checks remain separate.

## Deploy
This enhancement release is delivered as a source ZIP. This handoff does not publish any code or activate delivery. Production requires later acceptance, including the outstanding browser/device checks in the current report. Before any future database migration, reconcile installed migrations against the recovered records; do not blindly reapply older numbered migrations. Keep the dedicated snapshot-signing secret and existing account/access configuration. See the current handoff for scheduler and database status.

Owner reference: Admin controls → Owner handbook. Its API authorizes the exact configured owner. Never import its content into a client component or place it in `public/`.

## Product boundaries
Pace is a price-condition policy, not demonstrated investment outperformance. Confirmed and forming periods remain distinct. No broker execution or subscription-wide automation is enabled by this handoff.

Older release narratives are in `docs/archive/`; their setup claims and test counts are historical, not current instructions.

Latest automatic-coverage correction: [SYSTEMATIC-SCENARIO-COVERAGE-20261108.md](SYSTEMATIC-SCENARIO-COVERAGE-20261108.md).

Live baseline findings: [LIVE-SCENARIO-VALIDATION-20261108.md](LIVE-SCENARIO-VALIDATION-20261108.md).
