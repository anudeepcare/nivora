import { SUPPORT_EMAIL } from "./site-metadata.ts";
export const legalConfiguration = {
  operator: process.env.NEXT_PUBLIC_AURYN_OPERATOR || "AURYN",
  contact: process.env.NEXT_PUBLIC_AURYN_SUPPORT_EMAIL || SUPPORT_EMAIL,
  updated: "December 24, 2026",
  version: "auryn-20261224",
};
export type DocumentId =
  | "terms"
  | "privacy"
  | "risk"
  | "methodology"
  | "help"
  | "reliability";
export const documents: Record<
  DocumentId,
  { title: string; intro: string; sections: { title: string; text: string }[] }
> = {
  reliability: {
    title: "Data reliability & release notes",
    intro:
      "Understand what is measured, what is missing and which checks have actually run. This page is a release disclosure, not a live uptime monitor.",
    sections: [
      {
        title: "Freshness and coverage",
        text: "Quote timestamps and financial period ends describe different observations. Missing prices are excluded from priced portfolio value; older usable USD observations remain included and are visibly labelled. Holdings without matching USD prices cannot be combined into a dollar total without an FX conversion. A partial total is not the value of every holding.",
      },
      {
        title: "Models are conditional",
        text: "Cash-flow assumptions, forecast-multiple scenarios and analyst consensus answer different questions and can use different horizons. Their central values are not interchangeable. Screening scores use disclosed absolute anchors, not peer ranks or calibrated success probabilities.",
      },
      {
        title: "Known limitations",
        text: "Corporate-action and vendor revision reconciliation is not independently verified for every ticker. Options analytics, universal peer coverage, historical analog probabilities and all-customer continuous alert scheduling are not established in this release. A source link does not prove an independent filing audit.",
      },
      {
        title: "Recent corrections",
        text: "October 19: aligned portfolio exposure and headline inclusion rules for stale quotes and invalid records; separated cash-flow central assumptions from forecast-multiple scenarios; repaired mobile lens and Advanced navigation alignment; made Light the default for new users while preserving saved preferences.",
      },
      {
        title: "Verification scope",
        text: "Automated calculations, type checks and a production build are recorded in the release archive. These checks do not establish live provider entitlements, physical iPhone visual acceptance, payment processing, legal readiness or profitability. No numerical service-level or uptime guarantee is implied.",
      },
    ],
  },
  terms: {
    title: "Terms of use",
    intro:
      "Terms for the AURYN research service. Read the risk disclosure and privacy notice alongside these terms.",
    sections: [
      {
        title: "Purpose and your decisions",
        text: "AURYN provides research tools and general educational information. You remain responsible for choosing investments, checking facts, assessing suitability and obtaining professional advice where appropriate. Nothing here guarantees a result or creates a fiduciary or advisory relationship.",
      },
      {
        title: "Payments and card details",
        text: "Stripe hosts checkout and processes subscription payments. AURYN does not collect or store full payment-card numbers or card security codes. AURYN stores account and billing references, subscription status and paid-through dates to provide access. Stripe processes payment information under its own terms and privacy policy. AURYN remains responsible for its subscription service and customer support, including handling billing questions and refund requests. Using Stripe does not transfer all merchant responsibilities to Stripe. No charge is made simply for creating a Free account.",
      },
      {
        title: "Accounts and responsible use",
        text: "Keep your credentials secure and provide information you have permission to use. Do not attempt unauthorized access, disrupt the service, scrape restricted datasets or upload another person’s private financial information without authority.",
      },
      {
        title: "Data and models",
        text: "Quotes may be delayed, financial data may be revised, and coverage varies. Scores are reproducible screening rules, not recommendations or calibrated probabilities. User-entered assumptions are not company guidance. Review dates, reporting currency and model scope before acting.",
      },
      {
        title: "Paper trading",
        text: "Paper transactions and simulations are hypothetical. They may differ materially from real fills, liquidity, costs, taxes and market conditions. Connecting credentials does not itself authorize unrestricted live trading. Review the controls and permissions for each integration.",
      },
      {
        title: "Access and service changes",
        text: "Features and data availability can change or be interrupted. This release does not make an uptime, accuracy or investment-performance warranty. Free and paid features are described on Plans. Pro renews monthly at the price shown at checkout until canceled. Cancel future renewals through Manage subscription; paid access continues to the end of the paid billing period. Cancellation does not automatically refund past payments. Contact support for billing errors or refund requests; applicable consumer rights remain unchanged.",
      },
      {
        title: "Content and permissions",
        text: "You retain rights in your own submitted content. The service processes it to deliver the features you request. Third-party market data remains subject to its owners’ rights; access here does not grant redistribution rights.",
      },
      {
        title: "Changes and applicable rights",
        text: "Material revisions should be published with a new date and version. Nothing in these terms excludes rights that applicable law does not allow to be excluded. These terms do not select a court, compel arbitration or establish a regulatory exemption.",
      },
    ],
  },
  privacy: {
    title: "Privacy notice",
    intro:
      "What this research application processes, and the controls available in this deployment.",
    sections: [
      {
        title: "Billing information",
        text: "When you subscribe, Stripe processes your payment-card details. AURYN stores your account ID, Stripe customer and subscription references, payment-event references, plan status and billing dates; it does not store full card numbers or security codes. Payment and invoice information may be retained as required for billing, fraud prevention and applicable law. Stripe privacy information is available at https://stripe.com/privacy.",
      },
      {
        title: "Information you provide",
        text: "The application processes account identifiers, saved holdings, quantities, costs, watchlists, research requests and any notes or strategy information you submit. Support messages may include a screenshot you select and optional app version, page category and screen size. These are stored privately and may be sent to support through the configured email service. Avoid including credentials, government identifiers or information about other people in notes, screenshots or AI prompts.",
      },
      {
        title: "Google and X sign-in",
        text: "If you choose Google or X, the authentication service processes the account identifier, verified email when supplied and basic profile information needed to sign in. The provider handles its own consent process under its privacy policy. AURYN does not request permission to post on your behalf or access your brokerage through social sign-in. Accounts use the identity verified by the authentication service; financial records are not merged merely because an email address was typed.",
      },
      {
        title: "How information is used",
        text: "Account and portfolio records support sign-in, saved research and portfolio displays. Market-data requests use instrument identifiers. Brokerage integrations use their configured credentials and permissions. Hosting and authentication services can record operational and security logs.",
      },
      {
        title: "Device storage",
        text: "This device stores session information and preferences such as appearance, text size and motion. Account-saved research settings include style, depth, chart period, sorting and visible overview cards. Some caches and research tools retain local state. Clearing site data or removing an installed web app can remove device-only information. Confirm server-saved holdings before doing so.",
      },
      {
        title: "AI research",
        text: "When you ask a question, AURYN sends the question, ticker and selected public evidence to OpenAI to generate an answer. Research briefs use public company evidence. If you include public news, AURYN also sends your search topic and ticker to SentiSense. Keep personal information out of questions and search topics. Check AI responses against the sources.",
      },
      {
        title: "Portfolio alerts and delivery",
        text: "When you turn on automatic alerts, AURYN uses your rules, saved holdings and market data to check for changes. We store alert settings, your selected time zone, alert history and delivery records, including test results, with your account. For push alerts we store an installation ID and an Apple device token or browser subscription. Apple Push Notification service or your browser’s push service delivers the message. For email alerts, Resend processes the verified account email and message, which may include portfolio details.",
      },
      {
        title: "Notification controls",
        text: "Open Alerts to disconnect a device, stop emails or turn off automatic checks. If you enable push details, financial information can appear on the lock screen of each connected device. Disconnect a device before giving it to someone else. If you signed out offline, check your connected devices again when online.",
      },
      {
        title: "Service providers and sharing",
        text: "Authentication, database, hosting, market-data, AI and explicitly connected brokerage services process information needed for their functions. This notice does not promise that those services have identical retention, residency or security practices. Commercial operators must publish an accurate provider and sharing inventory.",
      },
      {
        title: "Your controls and requests",
        text: "You can remove saved holdings and watchlist entries in the app. To request deletion of your account and associated data, open Account on iOS or Settings on the web and choose Delete account. When available, this shows the processing time before you confirm. The operator processes requests manually and confirms completion by email. Records required by law may be retained. Use Contact for access or correction requests.",
      },
      {
        title: "Security and changes",
        text: "Use a unique password and protect devices and API credentials. No system is risk-free. The operator must maintain access controls, respond to incidents and keep this notice aligned with actual processing. This service is not intended for children to submit personal financial information.",
      },
    ],
  },
  risk: {
    title: "Investment risk disclosure",
    intro:
      "Understand the limits before relying on research, charts, simulations or model outputs.",
    sections: [
      {
        title: "Loss and uncertainty",
        text: "Investments can lose some or all of their value. Volatility, concentration, leverage, liquidity, issuer failure, currency movements and changing market conditions can produce losses. A good business can be an expensive investment.",
      },
      {
        title: "Hypothetical models",
        text: "Bear, base and bull cases are sensitivities to assumptions, not promised outcomes. Historical backtests are hypothetical and depend on data quality, universe selection, corporate actions, fees, taxes and slippage. Past performance does not predict future results.",
      },
      {
        title: "Signals and multipliers",
        text: "AURYN Pace levels describe accumulation zones rather than automatic contribution amounts. They are not leverage, return multiples or personal position-size instructions. A forming monthly signal can change; stronger daily-close readings do not rewrite the confirmed month.",
      },
      {
        title: "Data and AI",
        text: "Data can be missing, stale, restated or misclassified. Ownership and reported transaction data can be delayed and may lack role or transaction context. AI may make mistakes. Verify material conclusions against primary company disclosures.",
      },
      {
        title: "Options, positioning and hypothetical payoffs",
        text: "Options can lose the full premium. Short options may be assigned before expiry and can create stock, cash or margin obligations. Illustrated spreads assume both legs are managed together; realized losses can differ with assignment, execution and fees. Gamma exposure is a model under stated positioning assumptions, not observed dealer inventory or guaranteed support or resistance. End-of-day chains are not live executable quotes. Probability and volatility estimates are model-dependent; delta is not an exact probability of profit.",
      },
      {
        title: "Personal circumstances",
        text: "The service does not establish suitability for your financial situation, tax position, liquidity needs or investment objectives. Seek qualified advice when needed. A disclosure alone does not determine the operator’s regulatory obligations.",
      },
    ],
  },
  methodology: {
    title: "How AURYN reaches a view",
    intro:
      "Understand how AURYN brings business evidence, valuation and price context together, with the assumptions and limitations made clear.",
    sections: [
      {
        title: "Three separate questions",
        text: "Business evidence, valuation and timing are shown separately. Short-term weakness does not by itself invalidate a long-term business case. Published analyst opinions remain distinct from assumption-driven sensitivities.",
      },
      {
        title: "Eight evidence lenses",
        text: "Valuation, profitability, growth, financial health, cash quality, owner returns, moat and ownership/expectations organize the evidence. Numeric scores use defined absolute anchor rules. They are screening scores, not validated stock-return predictors. Missing metrics do not become zero. A composite requires at least four scored lenses.",
      },
      {
        title: "Style and coverage",
        text: "Balanced, Value, Growth, Income and Quality change the blend of available category scores, not the underlying facts or category calculations. Peer percentiles, own-history percentiles, model agreement and probability-like confidence are omitted unless their supporting data and evaluation exist. An evidence count is not a probability of success.",
      },
      {
        title: "Period and currency discipline",
        text: "Financial comparisons use compatible period scope, reporting basis and currency. Flow metrics use comparable annual or complete trailing periods. ROE, ROA and accruals require comparable beginning/end balance data. Ratios with non-positive denominators are withheld rather than set to zero.",
      },
      {
        title: "Cash-flow sensitivity",
        text: "The interactive tool starts from a reconciled OCF-less-capex proxy per current share. Growth fades to terminal growth across ten years. It discounts each cash flow plus the terminal perpetuity. It is not a full enterprise DCF or a claim that reported FCF is distributable equity cash flow. Defaults are assumptions; no calculated WACC is implied.",
      },
      {
        title: "Timing and distributions",
        text: "When four consecutive quarters in the prior comparable year show distributed sales and operating cash flow, Atlas assumes midyear receipts for eligible businesses. Rapid changes and incomplete histories keep year-end timing. Comparable forward sales ranges can support a rolling forecast. Each growth rate is limited to ±25% before blending historical and projected growth with equal log weights, subject to a sales range ceiling. The earnings approach can include interim dividends up to projected EPS when two years of payments support the indicated rate. Future distributions can change. For eligible banks and insurers, the exit price uses the geometric mean of the earnings estimate and a historical price-to-book estimate on projected book value. A separate residual income check assumes excess returns fade to zero over ten years. It does not set the valuation.",
      },
      {
        title: "What the price implies",
        text: "Atlas uses a reverse cash-flow calculation for eligible operating companies. Initial growth fades to 2.5% over ten years. The price test keeps the same margin path and share growth as the cash model. For eligible financial companies, the required return on book equity equals 2.5% plus price to book times the difference between the required return and 2.5%. Total equity can include preferred claims. Neither calculation affects the valuation. The separate stock pay check assumes compensation in cash when net issuance is zero. Missing cash statements or a change of valuation band can prevent an entry signal.",
      },
      {
        title: "Reverse and implied calculations",
        text: "Bisection solves for initial growth or a discount rate only when the target lies inside a valid bracket. The implied discount rate is not a prediction of realized return. Banks, insurers, crypto and unreconciled foreign listings are excluded from the generic sensitivity model.",
      },
      {
        title: "Historical observations",
        text: "No historical scores are recalculated and presented as observations made at the time.",
      },
      {
        title: "Worked examples",
        text: "If revenue is 100 and operating profit is 20 in the same currency and period, operating margin is 20%. If operating cash flow is 10 and capex is 30, cash after capex is −20 and FCF margin is −20%. A negative margin can exceed 100% in magnitude when spending exceeds revenue. These are arithmetic illustrations, not company data.",
      },
      {
        title: "Flags and review levels",
        text: "Flags apply disclosed deterministic thresholds to available data, including thin interest coverage, cash use, high stock pay, dilution and liquidity. Review levels are on-screen prompts, not automatic trading rules or proof of business failure. They do not certify that untested risks are absent.",
      },
      {
        title: "Timing and contributions",
        text: "Daily technicals use completed dated observations. The monthly accumulation policy requires consecutive month-end closes and distinguishes confirmed from forming readings. Technicals help describe entry conditions; they do not establish business value or a moat.",
      },
      {
        title: "Cycle-relative monthly policy",
        text: "Monthly-v5 uses the previous 12 completed monthly closes for the cycle average and sample spread, with a 10% spread floor. Twelve to 23 prior months are marked limited history; 24 prior months enable the robust-trend guard. P2/P3/P4 require 10%/25%/35% below the cycle average and 0.5/0.95/1.3 spread units. Positive-extension review retains the robust-trend upper guard and severe cycle checks. Weekly v1 is a separate policy using 52 completed weeks. US daily bars settle after 5 PM New York; crypto uses completed UTC days. Completed readings remain fixed for unchanged input history. Price policies have not established consistent outperformance; simulation results include costs and should be read alongside drawdowns and idle cash.",
      },
      {
        title: "Historical policy comparisons",
        text: "Per-company simulations use the same 100-unit monthly deposits, carry unspent cash without interest, prohibit borrowing, and execute only after the prior month signal at the next month first observed open. The final chronological 30% is shown separately with accounts restarted at zero. Costs are configurable. Month-end drawdown does not measure intramonth losses. Historical prices can be revised; dividends, taxes, delisted-universe coverage and point-in-time fundamentals are not modeled. Synthetic tests establish calculation mechanics, not investing performance.",
      },
      {
        title: "Evidence that needs more work",
        text: "Company descriptions do not prove competitive advantage. Management guidance hit rates need actual management guidance, not analyst consensus. Institutional changes need dated holdings history. Historical valuation ranks need price and financial snapshots that were actually available at each date. These values are not fabricated from a current snapshot.",
      },
      {
        title: "Validation limits",
        text: "Performance advantages have not been independently validated. Point-in-time observations and later outcomes are needed to evaluate them; calculation tests alone cannot establish investment performance.",
      },
    ],
  },
  help: {
    title: "Help & investing essentials",
    intro:
      "Start with the question you need answered. More metrics should make the decision clearer, not harder.",
    sections: [
      {
        title: "Where should I start?",
        text: "Search a company or a crypto pair. Overview brings together business evidence, price context, timing, the next scheduled report, supporting facts and risks. Select a lens to see the measurements behind it.",
      },
      {
        title: "Can I customize the view?",
        text: "Choose a research style and reading depth in settings. Long-term business and swing timing are different perspectives. Preferences stay on this device; they do not change company facts or produce personalized investment advice.",
      },
      {
        title: "What do the scores mean?",
        text: "Scores compare available measurements with transparent absolute anchors. They are not an expert rating, peer rank, predicted return or confidence percentage. Missing evidence remains unscored. A higher score does not make a stock safe or cheaply priced.",
      },
      {
        title: "What are revenue, margins and cash flow?",
        text: "Revenue is reported sales. Operating margin measures operating profit as a share of sales. AURYN FCF is operating cash flow less reported capex; company definitions can differ. Stock compensation and dilution need separate attention.",
      },
      {
        title: "How should I read bear, base and bull?",
        text: "They illustrate different assumptions. Read the horizon, growth, valuation multiple, dilution and discount assumptions. Do not compare a future scenario price directly with a present value without accounting for the horizon.",
      },
      {
        title: "AURYN Pace explained with an example",
        text: "P means Pace, AURYN’s accumulation-zone scale. P0 pauses buying. P1 is a watch zone. A separate trend check can qualify an entry. P2 is an initial zone: start or add small. P3 is a deeper zone: buy or add gradually. P4 is the deepest qualifying price zone: consider a larger part of planned accumulation within cash and position limits. Business checks must qualify before buying. These levels are not returns, leverage or suitable position sizes. Completed month readings are confirmed; the current month is forming and can change. A missing reading is not P0, and a business-risk pause does not overwrite the raw price reading.",
      },
      {
        title: "Why is something unavailable?",
        text: "The source may not cover the listing, currency or period; data can be stale or internally inconsistent. Some models are inappropriate for the sector. The app withholds unsupported numbers instead of replacing them with zero or generated values.",
      },
      {
        title: "Why do portfolio figures change?",
        text: "Prices can refresh at different times. Known priced value excludes missing observations. Recorded holdings and cost are not a transaction-aware performance history. A realized return or cash-flow-adjusted return needs transactions, not only current positions.",
      },
      {
        title: "Installed iPhone app",
        text: "Add AURYN to your Home Screen from Safari’s Share menu. Search, research and your saved account use the same workspace. If the keyboard is open, close it to see the full navigation. Report clipped controls through Contact; do not clear saved data as a routine troubleshooting step.",
      },
      {
        title: "Paper trading and AI",
        text: "AI research runs when requested and requires a configured provider. Paper trading is separate from live execution and requires its permissions and safeguards. Research labels and Pace signals do not themselves authorize an order.",
      },
    ],
  },
};

// Public methodology follows the production decision and Pace policies.
documents.methodology.sections.unshift({
  title: "AURYN View and AURYN Pace",
  text: "Current comparable growth, profitability and funding determine whether accumulation qualifies. P0 pauses additions. P1 normally means Watch or Hold. A passing business in an uptrend can qualify at P1 with fair or attractive value and RSI below 75 when available. P2 to P4 support tiered accumulation after business and funding checks. A verified expensive valuation blocks entry. Following a decline of at least 30%, recovery in these zones requires P3 or P4, a passing business record, a close above the 200-day average, fair or attractive value and RSI below 75 when available. P4 describes relative price only. Without confirmed Pace, an alternative entry requires a price at least 20% below the Atlas base, at most 35% downside to the bear value and RSI below 75 when available. High-sensitivity results cannot qualify a valuation-based entry. Incomplete assessments or unmet business checks show Review with a reason. Operating cash burn with less than 12 months of reported runway, or burn with uncovered interest and exhausted cash, triggers Reduce for holdings / Avoid for new purchases. Revenue declining more than 10%, operating losses and negative cash after capex in both comparable periods also trigger Reduce/Avoid. Sell requires operating cash burn, less than six months of runway, negative equity and debt together. Expansion capex alone is not distress. Forming readings never replace confirmed readings. These are transparent research heuristics, not validated forecasts or personal investment instructions.",
});
documents.methodology.sections.splice(1, 0, {
  title: "Atlas earnings scenarios",
  text: "Atlas pairs comparable EPS and P/E at the first settled close after each report. At least four observations are required. A report dated up to a week before the labeled quarter end needs a matching, later income statement filing. Its first eligible close follows that filing. Observations receive half weight after 1.5 reports. Historical multiples use the geometric mean of the corresponding and latest trailing EPS as their denominator. The model limits isolated log multiples to 2.5 robust deviations around the most recent eight observations’ median, using a scale of 1.4826 times the median absolute deviation with a log(1.10) minimum. As annual forecast EPS moves 1.25 to 2 times away from the recent median in either direction, the model progressively offsets up to half the log change from the latest trailing EPS to the forecast. A latest P/E outside 3–100×, a limited latest observation or fewer than four observations in that interval raises a sensitivity flag. The earnings model blends the latest adjusted post-report multiple with the historical geometric mean in log space. The blend coefficient on the latest observation declines linearly from 100% at three months or less to 75% at one year or more. It falls further when the observation exceeds the robust limit. The historical center also includes the latest observation. The sales model retains the historical mean. Above 40% comparable revenue growth, cash flow can contribute only alongside qualified earnings and two profitable, cash-positive periods. The base cash model uses comparable sales growth limited to ±25%, fading to 2.5% over ten years. In year one only, growth can reach the lower of observed sales growth, cash growth and 50% if both periods are profitable. Opposite conclusions beyond the ±10% valuation band cannot confirm entry. For each scenario and rate, Atlas averages eligible earnings and cash estimates while limiting the resulting shift from earnings to 30% in either direction. A binding base limit triggers high sensitivity. With three to five positive prior fiscal cash margins, investment as a share of sales outside both its historic range and 1.5 interquartile ranges beyond either quartile can move the projected cash margin toward the nearest quartile boundary over ten years. The change cannot exceed the investment deviation. The first year retains the reported margin. Bear and bull multiples start one historical log standard deviation either side of the selected center. When quarterly estimate series disagree repeatedly, or an estimate and actual both sit beyond the same end of a separate estimate range, the accounting basis requires review. The same applies to a loss on the diluted series despite positive report earnings. For these uncertain operating companies with complete sales ranges, the model limits base P/E using an optimistic full-payout illustration at the forecast year end. It uses the higher of recent and upper forecast sales growth, bounded from 3% to 25% for five years, then fading to 3% over five more years, discounted at 9%. When the positive earnings series grow apart, only the first 1.5 times the trailing earnings can receive this optimistic limit. Larger increases can still qualify at a multiple derived from the mean sales outlook, bounded from 0% to 25% and fading to 2.5% over ten years at a 10% discount. A diluted loss with negative or zero net income and nonpositive prior free cash flow uses this central limit directly. The bear multiple cannot exceed the revised base. The bull keeps the original multiple. Growth without reinvestment is a deliberately generous assumption. This illustration cannot establish fair value independently. Low, central and high earnings use the nearest eligible annual forecast at least 90 days ahead. Missing bounds use 20% stresses. If forecast EPS exceeds 1.5 times the latest trailing EPS, the low case uses the lower of trailing EPS and the low assumption. Discount rates are 13%, 10% and 9% over the remaining fiscal horizon. A separate sales model can use quarterly shares and post-filing price-to-sales ratios when earnings and cash flow do not qualify. Share dilution runs from the date of the last reported share count. The discount starts on the valuation date. This sensitivity cannot confirm an entry. Analyst price targets remain separate.",
});
documents.terms.sections.push({
  title: "Research and access limits",
  text: "Model scenarios depend on assumptions and can change with vendor corrections. You may use licensed data within your authorized account and plan. A trial or complimentary grant can expire without changing an existing paid subscription. Research access does not grant redistribution rights or permission to transact.",
});
documents.privacy.sections.push({
  title: "Research data and plan checks",
  text: "The service uses requested symbols to retrieve prices, company marks, financial statements and estimates from EODHD and SentiSense where available. Account identifiers, plan status, usage and grant dates support access checks. Authorized administrators can review and change feature availability and complimentary access. A device may cache public company marks.",
});
documents.privacy.sections.push({
  title: "Support requests",
  text: "The contact form stores your email, chosen topic and message so we can respond. Requests receive a reference number. A hashed network identifier is used to limit abuse; passwords, portfolio contents and payment card details are not automatically attached. If support email delivery is enabled, our email service processes the contact email and message. Use Contact for access or deletion requests. Never send secrets or payment card details.",
});
documents.help.sections.unshift({
  title: "Contact AURYN",
  text: "Choose Contact support below for help with your account, billing, privacy or a technical issue. Save the reference number shown after you submit your request, even if you don’t receive an email.",
});

documents.privacy.sections.push({
  title: "Optional analytics and your choices",
  text: "Optional Google Analytics runs only after you allow analytics. It measures coarse page categories, signup intent, search outcomes and performance buckets. We do not send search text, ticker symbols, email addresses, portfolio records, balances or support messages as analytics fields. Google receives network and device information when its service loads. Advertising storage and personalization are disabled. Decline keeps the product usable. Open Analytics preferences to withdraw consent; future app events stop and accessible analytics cookies are cleared. Withdrawal does not erase already collected aggregate information. Contact support@auryninvest.com for privacy requests.",
});
documents.methodology.sections.push({
  title: "Funded growth and contribution eligibility",
  text: "An ordinary operating company may qualify through funded growth: at least 20% comparable revenue growth, at least five percentage points of operating-margin improvement, positive cash with nonpositive net debt, and reported diluted weighted-share growth no greater than 10%. It needs nonnegative operating cash flow or at least 24 months of historical operating runway, plus nonnegative cash after capex or at least 18 months of investment runway. All required observations must be available and comparable. Freshness, conflicts and funding deterioration checks still apply. These conservative thresholds are transparent screening heuristics, not an optimized or backtested claim. A missing contribution level does not erase a separately supported business and valuation assessment. Watchlisting never implies ownership.",
});
