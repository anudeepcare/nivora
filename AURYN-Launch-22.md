# AURYN · Release 22 · Portfolio alerts and TestFlight

**December 21, 2026 · Private source · 0.22.0 (26) · Push signing enabled**

## Choose a team and environment

Apple's enrollment confirmation and your paid developer team must be visible before testing push on an iPhone. Open [Membership](https://developer.apple.com/account/), then refresh your Apple Account in Xcode settings. Select the enrolled team under **Auryn target → Signing & Capabilities**. Keep automatic signing on. The Personal Team shown in the earlier build error cannot sign push-enabled builds.

**AURYN Staging** has a separate ID and can run the examples before the test project is set up. It never sends alerts from the Preview server. **AURYN Production** connects to live services. Use only an approved pilot account for real device delivery. [Environment mapping](ENVIRONMENTS.md) and [App Store checklist](APP-STORE.md).

For public release, review [Apple’s guidelines](https://developer.apple.com/app-store/review/guidelines/) 3.2.1(viii) and 5.1.1(ix) with the actual product scope. Confirm who can submit AURYN before committing to a seller identity. Individual enrollment lists your legal name as the seller.

## The current installation

At the earlier pilot check the production scheduler was active. A read-only check found 12 successful schedule runs in an hour, two email jobs marked sent in 48 hours, no registered iOS devices and no accounts enrolled in the holding-move preset. Production had the Apple topic but lacked the three APNs credentials below. The queue trigger does not yet support the two December 21 updates. These observations describe the installation at review time. This package changes nothing in production.

## One-time owner setup

1. **Apple.** In [Identifiers](https://developer.apple.com/account/resources/identifiers/list), select your explicit App ID for `com.auryninvest.companion`. Verify the identifier against the Xcode target and enable **Push Notifications**. Use a paid team. Under [Keys](https://developer.apple.com/account/resources/authkeys/list), create or reuse an APNs signing key authorized for the environment you will test. Save the key file securely. Record the Key ID and the Team ID from your membership. The server uses one signing key at a time. Confirm the key covers production before TestFlight and sandbox before Debug.
2. **Vercel.** In [nivora → Settings → Environment Variables](https://vercel.com/anudeeppaleru/nivora/settings/environment-variables), set the following for **Production**. Keep the key out of source control, app bundles, screenshots and chat.

   | Variable | Value |
   | --- | --- |
   | `AURYN_APNS_TEAM_ID` | Apple Developer Team ID |
   | `AURYN_APNS_KEY_ID` | ID for this APNs key |
   | `AURYN_APNS_PRIVATE_KEY` | Entire multiline .p8 file including its first and last lines. Mark sensitive. |
   | `AURYN_APNS_TOPIC` | Verify it matches the signed bundle ID exactly. Already present at review. |

3. **Supabase.** Back up the database. In the intended project, apply the two existing web migration files below in order. Review the queue cleanup before running. It cancels pending messages that conflict with delivery preferences. The existing schedule is already active. Do not add another cron job.

   - `supabase/migrations/202612210001_alert_privacy.sql`
   - `supabase/migrations/202612210002_daily_email_only.sql`

4. **Server.** Set AURYN_ENVIRONMENT=production in Vercel Production, configure the deletion workflow and validate the separate Preview configuration first. Deploy the reviewed Web 22 source privately to the intended production project after the migrations. Preserve the existing pilot and email configuration. Check that `/auryn-release.json` reports `auryn-mobile-20261221-r22` and that the scheduler endpoint still receives requests. Real notifications are disabled on local and preview deployments. Keep the source private.
5. **iPhone.** Verify `bash PUSH.command status` reports enabled. Open `Auryn.xcodeproj` in Xcode, select **AURYN Production** and select the team enrolled in the Apple Developer Program under Signing & Capabilities. Verify the provisioning profile includes Push Notifications. The device entitlement is configured for sandbox in Debug and production in Release. Run Debug on an iPhone. Repeat the test below on a TestFlight build before releasing. Simulator results alone cannot verify delivery for this app.

## Test in five steps

1. Sign in with a verified account with advanced and portfolio access, outside sample or plan preview. Use saved holdings. The transaction ledger alone does not set holdings.
2. Tap **Portfolio → bell → Enable portfolio updates**, then allow notifications. This activates scheduled checks for your saved rules as well. No per-stock rule is needed. If already enrolled, open **Tools → Alerts → Alert delivery** and tap **Enable on this device** if offered. If previously denied, allow AURYN in iPhone notification settings.
3. Confirm **Automatic checks** and **Stock moves of ±5%**. To get the closing report, check **Email my account** and **Closing email**. Select **Only the closing email** to skip individual alert emails. Save edits. Reopen and verify the settings survived.
4. Tap **Test push on this device** and confirm. Tap **Test email** separately. No market movement is required. The server checks for work every five minutes. Tests bypass quiet hours and expire after 20 minutes. The account limit is three test requests per hour across channels. Watch **Last test** for the latest status per channel from the last 24 hours. Test with the app open and in the background. Tap the notification and verify that unlocking opens Alerts.
5. Confirm actual arrival on the phone and in the mailbox. A queued test is waiting. An accepted test reached the provider. A scan time indicates when a check began. None of these proves the subscriber saw the alert. If Apple accepted the test and a banner is absent, inspect Notification Center, Focus, Scheduled Summary, sound and banner permissions. Check junk mail for email. Disconnect an unused device and verify it disappears.

## Day-to-day behavior

- **Last trade** shows the market event in the device’s time zone. **Account → This device → How prices refresh** separates the incoming stream time and a full saved-price check. While open and streaming, the app can receive updates up to once per second for up to 30 symbols. It also checks saved prices about every two minutes during scheduled US trading windows and every 15 minutes outside them. Saved crypto keeps the two-minute interval. A fresh check can return the same trade.
- **Holding moves** use observed regular-session USD stock prices versus the prior close. A 5% rise or drop qualifies. The preset sends up to one move push per connected device per US trading day. Other qualifying stocks and directions appear in the inbox. Buying additional lots does not multiply alerts. Price feeds can lag and moves between scans may be missed.
- **Closing email** uses available prices during the first 45 minutes after the scheduled close, including early closes. A normal close is 3 PM in Chicago. Coverage can be partial. No eligible prices means no summary. The optional 8 AM briefing recaps alert activity using the saved schedule time zone. A new subscription starts in the device zone. Travel does not overwrite a saved schedule.
- **Check rules** evaluates custom rules. The scheduled job handles automatic holding moves. The separate portfolio drop rule requires complete eligible coverage. The pilot shares a budget of up to eight accounts and 36 quote slots per cycle, and 100 daily and 3,000 monthly email attempts across the application. Recheck capacity before public enrollment.

## Before submitting to the App Store

- Complete a signed Release archive, review the combined Xcode privacy report with dependencies, reconcile App Store privacy answers, and run TestFlight on a physical iPhone. Test opt-out, another account, sign-out, a denied permission and no connection. Confirm private information stays hidden by default.
- Set AURYN_DELETION_DAYS to a processing window your team can meet. Test in-app initiation, manual completion and user confirmation as described in [Account deletion](ACCOUNT-DELETION.md). See [Apple’s account deletion guidance](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/).
- Google and X can be offered by the app. Review guideline 4.8 for an equivalent privacy-preserving login option, such as Sign in with Apple, or confirm an applicable exception. Review financial-app eligibility and data redistribution rights for the intended public offering. See [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) and [APNs setup](https://developer.apple.com/help/account/capabilities/communicate-with-apns-using-authentication-tokens/).
