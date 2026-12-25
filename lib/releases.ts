export const APP_VERSION = "1.1.0-rc.2";
export type Release = {
  version: string;
  date: string;
  status: "candidate" | "published";
  title: string;
  groups: Record<string, string[]>;
};
export const releases: Release[] = [
  {
    version: APP_VERSION,
    date: "2026-12-24",
    status: "candidate",
    title: "From a daily alert to the full picture",
    groups: {
      "R86 · Valuation and timing": [
        "See the price behind each comparison and the condition behind Watch or Wait. Atlas separates model scenarios from analyst targets.",
        "Atlas keeps the latest reported earnings in view and reduces the influence of isolated multiples. A high-sensitivity range cannot confirm a valuation entry.",
      ],
      "AURYN Investors and tables": [
        "Explore reported holdings in AURYN Investors. Filter and sort company rows, compare magnitudes and open the underlying research.",
        "Sort across matching options before paging. Compare has a bottom-aligned footer. Portfolio history now guides empty accounts to transactions.",
      ],
      "Today & alerts": [
        "Find alerts and reviews on Today. Open a saved note or mark an alert as read for up to three highlighted companies.",
      ],
      "Search & research": [
        "Exact ticker matches appear first. Reopen search to revisit companies from this session.",
        "Check the 52-week closing range above the research tabs. Expand it to see more context for the price.",
      ],
      Portfolio: [
        "Compare today’s holdings with SPY and QQQ over one month to two years, where data is available. Select a date to inspect the difference.",
      ],
      "Settings & guardrails": [
        "Choose which research panels to show in Signals. Change the theme in Appearance.",
        "Review your position and cash limits under Guardrails. These checks do not execute or block trades.",
      ],
      "Research and Screener": [
        "On phones, annual charts separate values from years. Earnings and insider activity group figures by company. Scheduled calls show Eastern time.",
      ],
      "Still being verified": [
        "This is a release preview, not a deployment announcement. The private checks use completed sessions. Live streaming and installed app behavior still need device testing.",
      ],
    },
  },
  {
    version: "1.0.0",
    date: "2026-11-17",
    status: "candidate",
    title: "A cleaner workspace, with your controls intact.",
    groups: {
      "Research & workspace": [
        "Compact research and portfolio layouts keep evidence and decision tools together without repeating the same panels.",
        "Existing company research, comparison, saved holdings, and specialist tools remain available.",
      ],
      "Settings & guardrails": [
        "Signals appear first, with direct links to appearance, research, guardrails, and account settings.",
        "One guardrail section brings together position concentration, cash reserve, and modeled options-loss review limits. These controls do not execute or block trades.",
        "Saved signal visibility controls change research panels without changing data access.",
      ],
      "Help & administration": [
        "Help search now trims spaces, shows matching topics, and includes a reset. The owner handbook uses the same compact reading style.",
        "The support inbox adds refresh and filter reset. Email replies open your email app; provider acceptance is distinguished from inbox delivery.",
        "Pricing and public footer layouts are aligned and simplified, with plan access and legal links preserved.",
      ],
      "Still being verified": [
        "This build is under review. These notes describe implemented changes, not a deployment or end-to-end acceptance result.",
        "Live data availability depends on provider coverage and plan entitlements. Additional notification delivery is not active.",
        "Desktop, mobile, installed-app behavior, and independent financial reference checks still require final acceptance.",
      ],
    },
  },
];
export function latestPublished(items: Release[] = releases) {
  return (
    items
      .filter((x) => x.status === "published")
      .sort((a, b) => b.date.localeCompare(a.date))[0] ?? null
  );
}
