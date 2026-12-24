# AURYN Web and PWA · R74

See the [current setup and scenario guide](README.md) and [verification report](verification/r74/README.md).

---

## Historical project notes

# AURYN source handoff — 7 November 2026

Start with RELEASE-HANDOFF-20261107.md, REQUIREMENTS-STATUS-20261107.md and CONFIGURATION-20261107.md. The user wants the complete source ZIP, not deployment. Latest pass rebuilds Options/Labs/public/handbook surfaces, splits primary workspaces, fixes cache races and adds on-demand research receipts. Preserve these changes; do not restart from an older ZIP.

Current evidence is verification/performance-first/. Earlier verification counts and deployment instructions are historical. Real datasets, prospective records, participant sessions and physical-device/live-provider performance remain real-world checks. Advanced integrations explicitly marked unfinished in the inventory have not magically been completed. Never invent their completion.

No new schema migration is needed for the latest UI/cache/receipt changes. Reconcile installed recovered migrations by schema/content, not filename alone. Do not apply migrations, activate jobs or deploy unless the user requests that separately.
