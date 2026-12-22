# Test AURYN alerts in R52

**Read START-52.md first. Both live apps use the same delivery service.** Enable each installation separately. If both are enabled the same alert can appear once per app. Review [environment variables](ENVIRONMENTS.md) first.

[Set up portfolio alerts and prepare for TestFlight](AURYN-Launch-22.md)

**Test email** and **Test push** queue a channel test. **Check rules** on iOS and **Check now** on web evaluate custom rules. Only scheduled checks generate the portfolio alerts below. A queued request does not confirm delivery.

**Last test** reports a queued, accepted or unsuccessful test for the last 24 hours. The screen polls about every 30 seconds for several minutes after a test, while open. Reopen to check again. **Last scan started** means the scheduler selected this account. It does not guarantee every symbol was priced.

## Turn on portfolio alerts

Follow [the server setup](ALERTS.md), including the queue migration introduced with Web 19. Existing pilots reuse the same schedule. Install R52 after upgrading the server. Both clients share one account.

Verify that Vercel Production has `AURYN_ALERT_PILOT=enabled` and the Supabase job `auryn-notifications-pilot` runs every five minutes. Email also needs `RESEND_API_KEY` and a verified sender in `AURYN_ALERT_FROM` or `AURYN_SUPPORT_FROM`. Keep credentials on the server. Redeploy after changing production variables.

Use a verified account with advanced and portfolio access, outside demo and plan preview. Save your USD stock holdings in Portfolio. On a fresh account, tap **Portfolio → bell → Enable portfolio updates** on iOS or **Alerts → Enable portfolio alerts** on web. Allow push when prompted. Reopen settings. Verify automatic checks, stock moves, and, when email is available, the closing email and its daily-only restriction. No ticker entry or extra Save is required.

The preset limits move push to the first qualifying event per device per US trading date. Other moves remain in the inbox. Unrelated rules and explicit tests are separate. A user already receiving individual emails keeps that preference and can select closing email only. To configure individual options instead, use this table.

| Step | Web | Native iOS |
| --- | --- | --- |
| Open settings | Alerts → Delivery & schedule | Tools → Alerts → Alert delivery |
| Enable monitoring | Automatic checks | Automatic checks |
| Choose individual alerts | Holding moves of ±5% | Stock moves of ±5% |
| Choose the closing summary | Email alerts, then Daily portfolio email | Email my account, then Closing email |
| Apply | Save preferences | Save |

Turning off automatic checks clears both choices. Turning off email clears the closing summary. Reopen settings to verify your choices. The separate morning briefing recaps alert activity. The daily portfolio drop rule checks the combined move and requires complete USD stock coverage.

## What to expect

- **Stock moves.** An eligible holding triggers when the observed price rises or falls at least 5% from its previous close. Multiple lots count as one symbol. Expect at most one event per direction per symbol per New York trading day, in the AURYN inbox. The preset limits move pushes and emails as described above. Separate manually created rules can also fire.
- **Closing email.** On scheduled US trading days the job looks for fresh data from the close through 45 minutes afterward. Early closes follow the shorter session. It ranks percentage changes, counts rising and falling stocks and shows a weighted move using current quantities only with full coverage. Partial coverage is labeled. No qualifying quotes means no summary. The email includes symbols and moves even with push previews off. The summary also appears in your AURYN inbox. Push delivery is excluded.
- **Coverage.** The job checks weekdays from 9:30 AM through 4:45 PM New York time. It requires same-day regular-session USD stock quotes from 9:30 AM through 4 PM, an explicit previous close and prices no more than 45 minutes old that pass freshness checks. Delayed quotes can qualify. Cash, borrowing and other assets are excluded. Invalid lots exclude that symbol. More than 500 saved position rows or an incomplete position read skips the portfolio scan.
- **Timing.** Five-minute runs share a budget across accounts and symbols. Checks can miss temporary moves. Quiet hours can delay scheduled delivery. The pilot shares a limit of 100 email attempts per UTC day and 3,000 per UTC month across alerts, tests and support.

## Check locally without sending

With dependencies installed, run `node --test tests/alert-brief.test.mjs tests/portfolio-schedule.test.mjs tests/notifications.test.mjs tests/alerts-dispatch.test.mjs` in the web folder using Node 24. In the native folder with Swift available, run `python3 -B Review/SessionChecks.py`. These checks use fixtures. To verify actual delivery, use your own account below and confirm receipt in the mailbox or on the device.

## Try email and web push on your iPhone

1. Open [AURYN Alerts](https://www.auryninvest.com/alerts) in Safari and sign in with a verified account that has advanced access. Leave sample mode.
2. For push, choose **Share → Add to Home Screen**, open AURYN from its icon and sign in there. For email only, stay in your browser.
3. Open **Delivery & schedule**, enable **Automatic checks** and **Email alerts**, and choose **Save preferences**. Use **Test email**. Confirm if prompted. The test goes to your account address. Automatic checks are for ongoing monitoring. An email test only requires email to be enabled and saved.
4. Tap **Enable on this device**. Allow notifications and tap **Test** next to the connected browser. Confirm the request. Background the app.
5. Allow at least one five-minute delivery cycle. Check the inbox and junk mail. Test requests are limited to three per hour per account across all channels. A queued test is pending until the provider accepts it.

## Try a rule

Create a **Daily price drop** alert on a stock you follow. Enter **10** for a drop of at least 10% from the previous close. The rule uses observed prices and may miss moves between checks. Use a test message to check delivery without waiting for a price change. Turn on company news separately to receive new matching headlines.

## Production signing and provider settings (use START-52.md for preprod)

1. In [Apple Developer](https://developer.apple.com/account/resources/identifiers/list), enable **Push Notifications** for the explicit identifiers `com.auryninvest.companion` and `com.auryninvest.companion.staging`. Use your developer team and refresh any manual provisioning profiles.
2. In [Keys](https://developer.apple.com/account/resources/authkeys/list), create or reuse an Apple Push Notifications service signing key. Use a key authorized for the sandbox when testing from Xcode and production for TestFlight. The server uses one signing key at a time. Keep the .p8 file private. Save the Key ID and Team ID.
3. Open [Vercel production environment variables](https://vercel.com/anudeeppaleru/nivora/settings/environment-variables). Add `AURYN_APNS_TEAM_ID`, `AURYN_APNS_KEY_ID` and `AURYN_APNS_PRIVATE_KEY` for Production. Paste the entire .p8 text as the private key, including its first and last lines. Mark the private key sensitive. Keep the base topic com.auryninvest.companion. The server appends .staging for Staging registrations. The key must cover both apps. Redeploy the latest production build. Never send the key in chat or copy it into Xcode.
4. R52 has push signing configured by default. Open `Auryn.xcodeproj`, select either live scheme, choose the same team in Signing & Capabilities and run Debug on a real iPhone.
5. Sign in. Open **Tools → Alerts → Alert delivery**. Save any changes. Tap **Enable on this device**, grant permission and choose **Test push on this device**. Confirm and background the app. Check that tapping the notification opens the inbox after you unlock. Disconnect an unused browser to avoid receiving duplicate notifications on the same phone.

## If nothing arrives

- If **Delivery & schedule** is missing, check that you have signed into a verified account with access to Alerts. On native builds, open **Alert delivery**.
- If the portfolio choices are missing, verify portfolio access and that the deployed server returns the portfolioPreset capability.
- If **Test email** is missing, enable email and save. An unavailable email option can also mean that the server sender or pilot is disabled.
- If queued tests do not arrive, check the last scheduled dispatch, email quota and provider logs. Tests bypass quiet hours and expire after 20 minutes. Verify the web app or device is still connected to the same account. Email, web push and native iOS delivery are separate channels.
- The web push test checks the connected browser. A native iOS test requires Apple's push credentials, the correct signing environment and a real device.
