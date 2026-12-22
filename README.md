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
