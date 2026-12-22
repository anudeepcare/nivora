# AURYN · TestFlight and App Store

## 1. Set up Xcode

Choose the existing enrolled Apple Developer Program team in Xcode Settings → Apple Accounts. Reopen Xcode and refresh that account if it still shows only a Personal Team. In the Auryn **target** choose Signing & Capabilities → Automatically manage signing. Select that enrolled team for each configuration you intend to sign. Keep the two bundle IDs unchanged. The team identifier is intentionally unset in this private source export.

| Scheme | Intended use | Bundle ID | Connection |
| --- | --- | --- | --- |
| AURYN Staging | Simulator and test devices | com.auryninvest.companion.staging | Examples or isolated staging data |
| AURYN Production | Pilot, TestFlight and public app | com.auryninvest.companion | Live backend |

Both schemes use one target, one Swift source tree and one bundled calculation library. Register the corresponding IDs and enable Push Notifications under [Identifiers](https://developer.apple.com/account/resources/identifiers/list) before physical testing. Confirm your signing profiles are for the correct team. A Debug install uses sandbox APNs even with the Production scheme. TestFlight uses production APNs. Keep test users separate and use an approved pilot account for live delivery. The server blocks outbound delivery on Preview. No additional public app listing is needed for local Staging testing.

In the iOS folder run `bash VERIFY.command`. Exercise the smaller iPhone and iPad in both orientations. Check dark mode, larger text, VoiceOver, relaunch after sign-in, recovery links, background and foreground refresh, changing users, sample mode and denied permissions. Test on a physical device for scrolling and battery use. Review the paired Parity22.md checks in the iOS folder.

## 2. Resolve the release gates

- **Seller eligibility.** Before creating a distribution record, review the actual service and submitting entity against [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) 3.2.1(viii) and 5.1.1(ix). Confirm any required entity status, rights for market and logo data, and applicable distribution permissions. A subscription to Apple Developer by itself does not establish eligibility to offer a financial service. If uncertain, clarify directly with Apple before committing to a seller.
- **Account access.** Review guideline 4.8 for Google and X sign-in. Add an equivalent privacy-preserving login option such as Sign in with Apple if required, or document the applicable exception. Test password sign-in, email verification and recovery. Keep the review account free of personal holdings.
- **Privacy and deletion.** Configure [account deletion](ACCOUNT-DELETION.md) and test a full request, operator completion and confirmation. Review Xcode's combined privacy report, actual backend data flows, any third-party AI consent and App Store privacy answers. Verify support and privacy URLs work signed out. Review billing and external purchase rules for the final storefronts.
- **Service readiness.** Complete [the server and notification checks](AURYN-Launch-22.md). Test receipt on a signed device and in a real mailbox. Verify the 5% threshold, one daily move push limit, closing email coverage, quiet hours, opt-out and sign-out. Review pilot capacity before expanding access. The release ZIP does not deploy the backend.
- **Version.** This candidate is version 0.22.0 build 26. Confirm the intended public version and an unused build number in App Store Connect. Change both schemes together in Build/App.xcconfig, release.json, the public web release record and distribution assertions. Regenerate and verify before archiving.

## 3. Distribute in stages

1. In [App Store Connect](https://appstoreconnect.apple.com/apps), use the existing app record if present. Otherwise create one iOS record with the production bundle ID, a name Apple accepts, and a private SKU such as AURYN-IOS. Never upload the Staging archive under this record.
2. Select **AURYN Production** and a generic iOS device destination. Use Product → Archive. Run `python3 Review/CheckDistribution.py "/path/to/Auryn.xcarchive"` from the iOS folder on the Mac. Exit 1 means fix the failed check. Exit 2 indicates that Xcode still needs to distribution-sign the archive. If you export a distribution IPA, check it before upload. These local checks cannot replace Apple validation.
3. Use Organizer to validate, then Distribute App → App Store Connect → Upload. Wait for processing and address any privacy, export compliance or signing issues. Install via internal TestFlight, verify the production configuration and retest delivery from a real pilot account. Save the tested version, commit, device and results.
4. Before review, add actual device screenshots, support URL, privacy URL, age rating, data disclosures and review contact. Provide reviewer credentials through App Store Connect only. Explain the read-only research, ledger, optional alerts, sample flow and deletion path accurately. Use manual release until acceptance is confirmed.

## Draft listing

**Name** · AURYN

**Subtitle** · Stock research & portfolios

**Description**

Follow the companies you own and explore the ones on your watchlist. Atlas brings earnings, margins and cash flow together so you can compare a company's performance with its price. Pace shows how the current price fits its history and which business risks deserve a closer look.

Track holdings, compare scenarios and review your notes on iPhone and iPad. Prices may be delayed. Historical results and scenarios are illustrative. Recording a transaction in AURYN does not place an order.

**Keywords** · stocks,watchlist,earnings,valuation,diversification,cash flow,holdings,investing

Only describe notifications, subscription access or data providers in a public listing when they are available to the intended reviewers and customers.

[Apple enrollment](https://developer.apple.com/help/account/membership/program-enrollment/) · [Create a record](https://developer.apple.com/help/app-store-connect/create-an-app-record/add-a-new-app) · [Upload builds](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/) · [Account deletion](https://developer.apple.com/support/offering-account-deletion-in-your-app/)
