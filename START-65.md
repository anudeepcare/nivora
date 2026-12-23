# AURYN Studio R65 — Development candidate
Read docs/R65-STUDIO-REBUILD.md for exact scope, benchmark results, known gaps and release gates.

This ZIP is private source, not a production-ready validated release. It is not an update to the native iOS build.

From the extracted root:
1. Use Node 24 and run `npm ci`.
2. Use your existing staging environment variables; API keys are not included.
3. Run `npm run typecheck` and `npm run build`.
4. Review the local-only development fixture with `AURYN_ENABLE_PREVIEW=true npm run dev` and navigate to /preview/research/MSFT (fixture data is synthetic). Review public / and /login.
5. Use private staging to verify all account, portfolio, live-data and research states. Never use this as production investment decision evidence before financial validation.

Verification: 109/109 focused regressions, TypeScript, lint, production build (80/80 static pages), and 15/15 local HTTP smoke routes passed. Full regression, browser visual review, authenticated workflows and independent 50-company financial/valuation verification are not certified. See verification/REPORT.json.
