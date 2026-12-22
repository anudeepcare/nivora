# AURYN 30 • Before release

Unzip each package separately. This is a source handoff. Nothing is deployed. Keep your current release available for rollback.

## Local web
1. In the folder containing package.json use Node 24. Run npm ci, npm test and npm run build in sequence. For sample data run AURYN_ENABLE_PREVIEW=true npm run dev and open http://localhost:3000/preview/research/MSFT. Keep preview mode off on live deployments.
2. Open Research, try Revenue and an unsupported question. Check dates, missing data and citations. Turn off local AI and repeat. Optional device models depend on hardware, language and browser. Check the evidence before relying on generated wording.
3. Export Brief and Research. Open each PDF in Preview. Check axes, labels, source links, dates, page breaks and non-English characters. Standard PDF fonts may substitute characters. Check that private notes and balances stay out of company reports. Treat portfolio and memo exports as private. Repeat with a comparison and with sparse history. The Meridian Labs sample is fictional.
4. Review a historical date and compare closing prices to the chart. Replay measures price movement, excluding transactions and dividends. Check concentration and single-position stress against a small known portfolio. Verify Today drivers and stale prices.

## Isolated integration
Use a separate test account and isolated Supabase project with existing migrations in order. Back up first. Apply supabase/migrations/202612210004_note_history.sql from the web package once. Review privacy disclosures before enabling retention. Changed notes keep up to 20 prior versions starting after installation. Edit twice, reopen history, verify a second account cannot access it, then delete only the disposable note and confirm history disappears. Do not test deletion on real data.

## Native
AURYN Staging defaults to LIVE account services. For write tests configure isolated authentication and matching web 30 API first. See ENVIRONMENTS.md. Never put private server keys in the app. Open Auryn.xcodeproj in Xcode, select AURYN Staging and run on iPhone and iPad simulators. Check light and dark appearance, both rotations, large text, signed-out home, login, Today, portfolio, Ask, notes, historical review and PDF sharing to Files. Verify unavailable-model fallback and offline recovery. Native report sections differ from web.

## Release gates
Follow TEST-ALERTS.md in the native package on a signed test device with controlled recipients. Check overlapping favorites, watchlist and holdings, duplicate headlines, filings, 5% and 10% threshold crossings, disabled permission, and a single branded daily digest without individual drawdown emails. Existing push and mail setup requires separate verification. Check sign-out and account switching for stale private data. Compare cold and warm load times on real devices. Hold release until all critical flows pass. See START-29.md for earlier setup.
