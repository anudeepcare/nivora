"use client";

import { useCallback, useState } from "react";
import { SecurityLogo } from "./Ui";
import s from "./ListingMark.module.css";

// Mobile and desktop representations coexist in the DOM. Request only the marks
// near the visible rows, using a single observer for every list on the page.
const pending = new WeakMap<Element, () => void>();
let observer: IntersectionObserver | undefined;

function watch(element: HTMLSpanElement, reveal: () => void) {
  if (typeof IntersectionObserver === "undefined") {
    reveal();
    return;
  }
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        observer?.unobserve(target);
        pending.get(target)?.();
        pending.delete(target);
      }
    },
    { rootMargin: "160px 0px" },
  );
  pending.set(element, reveal);
  observer.observe(element);
  return () => {
    observer?.unobserve(element);
    pending.delete(element);
  };
}

/** Decorative compact mark, always paired with a readable ticker. */
export default function ListingMark({
  symbol,
  size = 24,
}: {
  symbol: string;
  size?: number;
}) {
  const [visible, show] = useState(false);
  const ref = useCallback((node: HTMLSpanElement | null) => {
    if (node) return watch(node, () => show(true));
  }, []);
  return (
    <span
      ref={ref}
      className={s.mark}
      data-listing-mark=""
      aria-hidden="true"
      style={{ width: size, height: size }}
    >
      {visible && <SecurityLogo key={symbol} symbol={symbol} size={size} />}
    </span>
  );
}
