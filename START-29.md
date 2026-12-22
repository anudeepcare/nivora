# AURYN 29 · Private testing

Extract the two projects separately. Web 27 and iOS 28 are the baselines. Compare with your branch before merging. Native marketing version remains 0.22.0, build 29. No database migration, paid AI key or scheduled delivery is required for the new research tools.

## Start here

1. For web, use Node 24 in the extracted web directory. Run npm ci, then npm run build. For a local fixture walkthrough run AURYN_ENABLE_PREVIEW=true npm run dev and open http://localhost:3000/preview/research/MSFT. Use a private Preview deployment with isolated test credentials for persistence checks.
2. For iOS, open Auryn.xcodeproj in Xcode. Use the AURYN Staging scheme for read-only testing. **This scheme connects to production accounts and real portfolios.** It will not see the new note lookup until its API host runs web 29. Use a separate test project and disposable account for write tests. Check ENVIRONMENTS.md for configuration. Test on iPhone and iPad in both orientations, light and dark, with large text.
3. Research → open a company → Ask AURYN. Try Revenue, Cash flow, Risk, Pace and 10-K. Compare dates and values with the source. Try a missing metric and a prediction. Expect missing evidence instead of a guessed price. Switch companies and verify the answer clears. Existing report permissions and data quotas still apply.
4. On devices offering a ready local model, choose Explain on device. Verify wording against the report. Repeat with the model disabled. Source rows should still work. Try news on Today and a comparison. The new Ask flow requires no remote model. The existing report, account and market requests still need network access. Other legacy AI services have not been removed.
5. Open My notes. In a test account write “Risk is dilution. Next quarter check revenue. Reconsider below 1.25.” Fill one field yourself. Organize and verify the manual entry stays intact. Save, reload, switch symbols, reopen the first note, and verify the same note on the other client. Check an older note in a fixture with over 200 notes. Test failure and retry. Never use your production notes as fixtures.
6. Portfolio → What if my holdings move? For $10,000 of priced investments, −10% should show −$1,000 and $9,000. Return to zero. No transaction should appear. Check partial pricing and hidden totals.
7. For previous alerts and email setup follow START-27.md and TEST-ALERTS.md where included. Keep real dispatch disabled during testing. Test push separately using a correctly provisioned device and isolated test target. This archive does not enable delivery or update an App Store submission.

Hold production until native builds, device checks, account isolation, data freshness and the full web regression suite pass. Keep the previous working deployment for rollback.
