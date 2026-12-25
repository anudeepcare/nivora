import type { KeyboardEvent } from "react";

export function nextSelectionIndex(key: string, index: number, count: number) {
  if (count < 1 || index < 0) return null;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (key === "ArrowRight") return (index + 1) % count;
  if (key === "ArrowLeft") return (index + count - 1) % count;
  return null;
}

/** Move focus only. Enter/Space keeps the button's existing activation behavior. */
export function navigateSelection(event: KeyboardEvent<HTMLElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const buttons = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>(
      ":scope > button:not(:disabled)",
    ),
  ).filter(
    (button) => !button.getClientRects || button.getClientRects().length,
  );
  const index = buttons.indexOf(event.target as HTMLButtonElement);
  const next = nextSelectionIndex(event.key, index, buttons.length);
  if (next == null) return;
  event.preventDefault();
  buttons[next]?.focus();
}

/**
 * Each research row owns its horizontal position. Link changes, direct taps
 * and restored views use the same ARIA state. Scrolling by hand only updates
 * the edge cues, so swiping away from the selected item is always possible.
 */
export function observeResearchRail(navigation: HTMLElement | null) {
  if (!navigation) return;

  const updateEdges = () => {
    const { scrollLeft, scrollWidth, clientWidth } = navigation;
    navigation.toggleAttribute("data-more-before", scrollLeft > 1);
    navigation.toggleAttribute(
      "data-more-after",
      scrollWidth - clientWidth - scrollLeft > 1,
    );
  };

  const reveal = (item: Element | null) => {
    if (
      item &&
      navigation.clientWidth &&
      navigation.scrollWidth > navigation.clientWidth
    ) {
      const frame = navigation.getBoundingClientRect();
      const target = item.getBoundingClientRect();
      // Leave a full label outside the small fade on either edge.
      const inset = Math.min(
        navigation.hasAttribute?.("data-research-nav") &&
          navigation.querySelector("[data-rail-edge]")
          ? 44
          : 24,
        Math.max(0, (frame.width - target.width) / 2),
      );
      if (
        target.left < frame.left + inset ||
        target.right > frame.right - inset
      )
        navigation.scrollLeft +=
          target.left - frame.left - (frame.width - target.width) / 2;
    }
    updateEdges();
  };
  const revealSelection = () =>
    reveal(
      navigation.querySelector(
        ':scope > :is(button, a):is([aria-current="page"], [aria-pressed="true"])',
      ),
    );
  const focus = (event: FocusEvent) => {
    if (
      event.target instanceof Element &&
      event.target.matches(":is(button, a):focus-visible")
    )
      reveal(event.target);
  };

  const size = new ResizeObserver(revealSelection);
  const observeSize = () => {
    size.disconnect();
    size.observe(navigation);
    for (const child of navigation.children) size.observe(child);
  };
  observeSize();
  const changes = new MutationObserver((records) => {
    if (records.some(({ type }) => type === "childList")) observeSize();
    revealSelection();
  });
  changes.observe(navigation, {
    childList: true,
    subtree: true,
    attributeFilter: ["aria-current", "aria-pressed"],
  });
  navigation.addEventListener("focusin", focus);
  navigation.addEventListener("scroll", updateEdges, { passive: true });
  revealSelection();
  return () => {
    size.disconnect();
    changes.disconnect();
    navigation.removeEventListener("focusin", focus);
    navigation.removeEventListener("scroll", updateEdges);
  };
}
