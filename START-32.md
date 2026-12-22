# AURYN 32 · Staging guide

This is a source package. No hosted changes have been made. START-30.md covers the database, setup and notification tests. iOS staging can connect to live accounts, so use a disposable test user and isolated services for changes. Do not upload to the App Store without checking the version and incrementing the build number.

## Stock navigation
On iOS the primary strip includes Ask, Atlas, Pace, Chart and Value when entitled. Tap the ellipsis or the ticker to reach the complete directory. Company contains Business, Analysts, Ownership and News. Trading contains Technicals, Indicators and Options. Workspace contains Notes. The menu respects asset and plan restrictions. Chart links to Atlas for the decision and case cards that used to repeat there. Use Back to return from Ask or a secondary view. Reports and notes contains the PDF controls on a loaded report.

On web, use the research section selector on mobile or More on desktop. Atlas retains Financials, Analysts and Peers. Chart uses Technicals, Value uses Scenarios. Ownership, Events, Indicators and Options remain available. Ask and PDFs are above the selected section. Close Ask with Back to report. The prior section button switches to the last selected section.

## Ask acceptance
1. With a loaded report, try Overview, revenue, Pace, risk, filings and a completely unrelated question. Clear must remove results and editing should hide the previous answer. Try a missing period and a restricted account.
2. From APP type NVIDIA, CIFR, NBIS or IREN. Follow the matching research link and verify its symbol, data and timestamp. Named shortcuts cover these five companies. Use normal stock search for others. A switch may count against account limits. This is single-company research. Cross-company comparisons use the existing comparison tool.
3. Explain uses a device model where available. A source extract appears immediately. Test Cancel, changing the topic mid-request, disabled AI and a slow model. The extract remains if a draft times out or fails checks. The numerical guard does not verify every statement. Check original sources. Drafts are optional. No new paid model credentials are required.
4. Run npm ci, npm run build and npm test in web. Open Auryn.xcodeproj on Mac and test both phone and tablet. Check the full directory, theme, scrolling, account switching, links, PDF and large text. Check real notifications and daily email separately before release.

## Account emails
The web ZIP includes supabase/templates/confirmation.html and recovery.html. Hosted Supabase does not automatically import these on web deploy. Save current templates and subjects first. Use an isolated Supabase project. In Authentication > Email Templates paste the corresponding HTML body into each template and save.
- Confirm signup — subject “Confirm your AURYN account”
- Reset password — subject “Reset your AURYN password”

Preserve {{ .ConfirmationURL }} exactly. Keep allowed callback URLs for web, signup, password recovery and iOS. Check the existing SMTP sender and disable link rewriting. Test signup and password reset using a test mailbox on web and iOS. Check the inbox, spam, expired links, reused links and return path. Confirmation mail requires email confirmation enabled. Preview PDF buttons are inactive. Restore the old template and subject if tests fail. See https://supabase.com/docs/guides/auth/auth-email-templates

The separate APP equity report is a manually researched example. In-app PDFs use the report generator and may differ. This iteration does not replace existing alert, digest or journal services.
