/* Playwright evaluates this expression in the page. Return overflow, overlapping borders, broken amounts and page spill. */
() => {
  const name = (e) =>
    e?.getAttribute("data-atlas") ||
    e?.getAttribute("aria-label")?.slice(0, 24) ||
    e?.classList?.[0]?.replace(/^[^_]+_[^_]+__/, "")?.slice(-30) ||
    e?.tagName;
  const bad = new Set(),
    dup = new Set(),
    wrap = new Set();
  const box = (e) => e.getBoundingClientRect(),
    style = (e) => getComputedStyle(e);
  for (const e of document.querySelectorAll(
    "main *,dialog[open],dialog[open] *",
  )) {
    if (
      !(e instanceof HTMLElement) ||
      e.clientWidth < 5 ||
      !e.offsetHeight ||
      e.tagName === "OPTION" ||
      (e.closest("details:not([open])") && !e.closest("summary"))
    )
      continue;
    const b = box(e),
      s = style(e),
      p = e.parentElement,
      k = name(p) + ">" + name(e);
    const axisFits =
      e.matches('[aria-label="Inspect settled price and Pace"]') &&
      b.left + e.scrollWidth <= box(p).right + 1.5;
    if (
      !axisFits &&
      e.scrollWidth > e.clientWidth + 3 &&
      s.overflowX !== "auto" &&
      s.overflowX !== "scroll" &&
      s.textOverflow !== "ellipsis" &&
      !e.matches("input,textarea,select")
    )
      bad.add(k + ":" + (e.scrollWidth - e.clientWidth));
    if (
      e.childElementCount === 0 &&
      /^[−+\-]?(\$|[A-Z]{2,3}¥|€|£|¥)[\d,.]+$/.test(e.innerText?.trim())
    ) {
      let r = document.createRange();
      r.selectNodeContents(e);
      if (new Set([...r.getClientRects()].map((r) => Math.round(r.y))).size > 1)
        wrap.add(k);
    }
    if (b.width < 80 || e.matches("button,input,select,textarea")) continue;
    if (
      s.borderTopWidth === "1px" ||
      s.borderLeftWidth === "1px" ||
      s.borderBottomWidth === "1px"
    ) {
      let prev = e.previousElementSibling;
      if (
        prev &&
        prev.clientWidth > 50 &&
        s.borderTopWidth === "1px" &&
        style(prev).borderBottomWidth === "1px" &&
        Math.abs(box(prev).bottom - b.top) <= 1
      )
        dup.add("stack " + name(prev) + "+" + name(e));
      for (let a = p; a && a !== document.body; a = a.parentElement) {
        if (!a.offsetWidth) continue;
        const r = box(a);
        if (b.width < r.width - 6) break;
        if (
          (s.borderLeftWidth === "1px" &&
            style(a).borderLeftWidth === "1px" &&
            Math.abs(b.left - r.left) < 2) ||
          (s.borderTopWidth === "1px" &&
            style(a).borderTopWidth === "1px" &&
            Math.abs(b.top - r.top) < 2) ||
          (s.borderBottomWidth === "1px" &&
            style(a).borderBottomWidth === "1px" &&
            Math.abs(b.bottom - r.bottom) < 2)
        )
          dup.add(name(a) + "/" + k);
      }
    }
  }
  return [
    [...bad],
    [...dup],
    [...wrap],
    document.documentElement.scrollWidth > innerWidth + 1,
  ];
};
