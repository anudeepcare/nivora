"use client";

import { usePathname } from "next/navigation";
import { api } from "@/lib/client";
import { amount, dateLabel, symbolInput } from "@/lib/format";
import { readResource, type ResourceCache } from "@/lib/resource-cache";
import { cachedQuotes } from "@/lib/shared-quotes";
import { useProduct } from "./Session";
import { SecurityLogo } from "./Ui";
import PanelProgress from "./PanelProgress";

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
  const title = q?.company?.name ?? ticker;
  return (
    <section className="research-loading">
      {title && (
        <header>
          {ticker && <SecurityLogo symbol={ticker} size={36} />}
          <div>
            <h1>{title}</h1>
            {title !== ticker && ticker && <small>{ticker}</small>}
          </div>
          {q?.quote?.price != null && (
            <div data-loading-quote="">
              <strong>{amount(q.quote.price, q.quote.currency)}</strong>
              <small>Last quote</small>
            </div>
          )}
          {q?.quote?.price != null && q.quote.asOf && (
            <small data-loading-date="">{dateLabel(q.quote.asOf)}</small>
          )}
        </header>
      )}
      <PanelProgress label="Loading research" />
    </section>
  );
}
