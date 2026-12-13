"use client";

import { usePathname } from "next/navigation";
import { api } from "@/lib/client";
import { amount, dateLabel, symbolInput } from "@/lib/format";
import { readResource, type ResourceCache } from "@/lib/resource-cache";
import { cachedQuotes } from "@/lib/shared-quotes";
import { useProduct } from "./Session";
import { SecurityLogo } from "./Ui";
import experience from "./IntegratedExperience.module.css";
import pace from "./ResearchHeaderPace.module.css";

export function linkedSymbol(path: string) {
  const match = /^\/(?:preview\/)?research\/([^/]+)\/?$/.exec(path);
  if (!match) return null;
  try {
    return symbolInput(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
}

// Start only on a committed selection. No market requests on hover or typing.
export function openResearch(cache: ResourceCache, symbol: string) {
  const key = `research/${encodeURIComponent(symbol.replace("/", "-"))}`;
  void readResource(cache, key, 300000, () => api(key)).catch(() => {});
  void import("./Research").catch(() => {});
}

// The code and the data may arrive in either order. Keep the same header in both cases.
export default function ResearchOpening({ symbol }: { symbol?: string }) {
  const { demo, cache } = useProduct();
  const path = usePathname();
  const ticker = symbol ?? linkedSymbol(path) ?? "";
  const q = demo
    ? demo.research[ticker]
    : cachedQuotes(cache, [ticker])[ticker];
  return (
    <section aria-busy="true" className="research-loading">
      <header
        className={`${experience.stockHeader} ${pace.header} ${pace.loading}`}
      >
        <div className={`${experience.stockIdentity} ${pace.identity}`}>
          {ticker && <SecurityLogo symbol={ticker} size={52} />}
          <div>
            <h1>{q?.company?.name ?? (ticker || "Research")}</h1>
            <small role="status">{ticker} · Loading research</small>
          </div>
        </div>
        <div className={`au-price ${pace.price}`}>
          {q?.quote ? amount(q.quote.price, q.quote.currency) : "—"}
          {q?.quote?.asOf && (
            <small>Last quote · {dateLabel(q.quote.asOf)}</small>
          )}
        </div>
      </header>
      <div aria-hidden="true" data-research-placeholder="">
        <div />
        <div />
        <div />
      </div>
    </section>
  );
}
