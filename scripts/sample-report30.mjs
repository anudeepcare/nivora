import { demoData } from "../tests/fixtures/demo.ts";
import { companyBook } from "../lib/report30.ts";
import { renderBook } from "../lib/pdf30.ts";
import fs from "node:fs";
const r = demoData.research.MSFT;
const b = companyBook(
  {
    ...r,
    company: {
      ...r.company,
      symbol: "DEMO",
      name: "Meridian Labs · Fictional",
    },
    filings: [],
    issues: [],
    demo: true,
  },
  { overview: true, technicals: true, financials: true },
  true,
);
b.sheets[0].rows.splice(0, 0, {
  label: "The business",
  value:
    "Meridian sells laboratory software. In this fictional case, annual subscriptions renew as research teams add seats. The key question is how much growth comes from new customers versus price increases.",
});
b.sheets.splice(1, 0, {
  title: "How much growth is priced in?",
  sub: "Illustrative valuation  /  USD",
  rows: [
    {
      label: "The starting point",
      value:
        "At $428.60 per share and 7.4 billion shares, the equity value is roughly $3.17 trillion. That is 36.3 times the latest annual profit of $87.33 billion.",
    },
    {
      label: "The tension",
      value:
        "Sales increased by $30.34 billion each year in this example. As the company grew, that same increase took growth from 23.3% to 12.1%. The business kept adding sales, but the growth rate nearly halved.",
    },
    {
      label: "A tougher test",
      value:
        "At a hypothetical 30 times earnings, holding the share price steady would require $105.72 billion in annual profit, about 21% above the latest year. At a 31% margin, that implies roughly $341 billion in sales.",
    },
    {
      label: "What could help",
      value:
        "Expansion into existing labs could spread support costs over more seats. Check renewal rates and sales per customer before assuming margin gains.",
    },
    {
      label: "What could break",
      value:
        "Discounts could protect renewals while eroding profit. If revenue grows but cash collection slows, inspect receivables and contract terms.",
    },
    {
      label: "Method",
      value:
        "Share count held constant. Multiples are scenarios, not price targets. All company details and financial figures are fictional.",
    },
  ],
  chart: {
    label: "Annual profit needed to support $428.60 per share  /  USD billions",
    bars: true,
    points: [25, 30, 35, 40].map((v) => ({ x: v + "x", y: (428.6 * 7.4) / v })),
  },
});
for (const s of b.sheets) {
  s.sub = "SYNTHETIC EXAMPLE  /  " + s.sub.replace("Illustrative data · ", "");
  for (const row of s.rows) delete row.url;
}
fs.writeFileSync("public/AURYN-Sample-30.pdf", await renderBook(b));
