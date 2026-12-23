# AURYN Web and PWA R63
Mobile navigation revision. Today has fixed tabs with additional tools under Markets. Research uses aligned tabs and a compact quote toggle. Project files at archive root. Keep your existing environment configuration. No database or native changes.
Install with npm ci, then npm run build.
For local browser checks use AURYN_ENABLE_PREVIEW=true npm run dev -- --hostname 127.0.0.1 --port 3196
With Python Playwright and Chromium installed, run python scripts/check-phone-workflow.py in another terminal.
Preview data is illustrative. This test covers presentation and controls, not authenticated live services.
