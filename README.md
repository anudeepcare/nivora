# AURYN Web and PWA · R81

Private source for local review, 24 December 2026. This package uses the app root directly. The layout identifier in `public/auryn-release.json` is `auryn-studio-20261224-r81`. Earlier release notes and audit files in this repository describe their original builds. No hosted environment or native app has been changed.

## Private build

The [review and test results](verification/r81/README.md), [route matrix](verification/r81/routes.csv), [file changes](verification/r81/changes.tsv) and [stock checks](verification/r81/stocks.json) describe this release. No external hosting is needed. Verify the extracted files before installing packages with `shasum -a 256 -c R81-SHA256.txt` on macOS or `sha256sum -c R81-SHA256.txt` on Linux.

## See the new workspace

Open [the before and after gallery](verification/r81/screens.html) after extracting the ZIP. Start with Holdings, Research layout and rotation, or Portfolio filter and sort. The stock audit below the gallery shows the 50 archived observations. Choose Previous, Current or Compare to inspect the same example at the same width. The captures use local demo data. An isolated test copy supplies additional illustrative observations and positions.

The company summary shows the range once. The marker and distance from the high share the same completed daily prices. Use the arrow for other available facts and the information icons for calculation details, assumptions and dates. The main research rail uses a stronger selection fill than local filters. Account comparisons, custom watchlist conditions and research notes remain available on demand.

A browser that is already running an older installed copy needs to load the new deployment first. After saving any edits, choose **Update & reload** when prompted. Check the release at `/auryn-release.json` on the same host.

Use Node 24.x and run these commands in the extracted project root on macOS or Linux.

```sh
npm ci
AURYN_ENABLE_PREVIEW=true npm run dev -- --hostname 127.0.0.1
```

Open [APP research](http://127.0.0.1:3000/preview/research/APP) to see Pace and the three Atlas estimates. Try [IREN](http://127.0.0.1:3000/preview/research/IREN) to see how the interface handles gaps in the sample. Choose a move such as ±20%, then open Valuation. Both views retain that assumption. Prices and financials in local preview are illustrative. The preview disables account actions and connected feeds.

The [portfolio](http://127.0.0.1:3000/preview/portfolio), [heatmap](http://127.0.0.1:3000/preview/research?view=heatmap) and [public home page](http://127.0.0.1:3000/) use the same local server. Turn preview off for connected use. See [environment setup](ENVIRONMENTS.md) for authentication, server access and account separation. No credentials are packaged.

## What the cases mean

Overview and Valuation share the same case selection. Read the label above the three values.

1. **Atlas fair value** estimates present value when the applicable model and underlying business evidence qualify.
2. **Conditional earnings or revenue scenarios** apply stressed multiples to eligible fiscal estimates. These values depend on assumptions. Revenue cases also account for dated net debt and the share basis.
3. **Analyst price targets** show one complete, dated low, mean and high range when available. They stay separate from the AURYN model and the Pace decision.
4. **Price what-if** illustrates a selected percentage move around an eligible reference close. There is no model output in this state. A missing or unsafe reference can still prevent a dollar display.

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
node scripts/verify-r74-archive.mjs
node --experimental-strip-types scripts/verify-r81.mjs
node --experimental-transform-types scripts/check-r74-coverage.mjs
```

The [verification report](verification/r81/README.md) distinguishes sample data, archived observations, browser checks and live services. To measure current coverage, use an authorized server with `EODHD_API_KEY` and `SENTISENSE_API_KEY` in a private, uncommitted `.env.local` file. These two optional live checks consume provider credits. The first checks the five specified identifiers individually. The second uses all 50 archived symbols.

```sh
node --experimental-transform-types --env-file=.env.local scripts/check-r74-coverage.mjs --live SOFI IREN NBIS FPS FOS
node --experimental-transform-types --env-file=.env.local scripts/check-r74-coverage.mjs --live
```

The live command exits nonzero on missing cases, invalid order, an inconsistent analyst comparison, an unreadable instrument or provider error. Review the method count separately. A complete set of analyst targets does not qualify as independent fair value. FOS and FPS are distinct queries and never substituted for one another.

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
