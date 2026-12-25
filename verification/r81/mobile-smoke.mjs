// Local-only browser regression. Supply a Playwright Browser or run from the command line.
// The dev preview never writes to an account. No credentials or provider calls are needed.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

export async function verify(browser, port = 3000) {
  assert.match(String(port), /^\d{1,5}$/);
  const origin = "http://127.0.0.1:" + port;
  const page = await browser.newPage({
    viewport: { width: 402, height: 874 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
    deviceScaleFactor: 1,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "standalone", {
        value: true,
        configurable: true,
      }),
    );
    const session = await page.context().newCDPSession(page);
    const check = async (width) => {
      await page.setViewportSize({
        width,
        height: width === 402 ? 874 : width === 320 ? 672 : 844,
      });
      await session.send("Emulation.setSafeAreaInsetsOverride", {
        insets: { top: 59, bottom: 34, left: 0, right: 0 },
      });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(260);
      const faults = await page.evaluate(() => {
        const faults = [];
        if (document.documentElement.scrollWidth > window.innerWidth + 1)
          faults.push("page overflow");
        for (const group of document.querySelectorAll(
          '[data-position-detail],nav[aria-label="Mobile navigation"],[data-research-nav="primary"]',
        )) {
          const boxes = [];
          for (const node of group.querySelectorAll("dt,dd,button,a")) {
            if (!node.offsetWidth) continue;
            const box = node.getBoundingClientRect(),
              parent = group.getBoundingClientRect();
            const label = node.getAttribute("aria-label") || node.innerText;
            if (
              box.left < parent.left - 1 ||
              box.right > parent.right + 1 ||
              node.scrollWidth > node.clientWidth + 1
            )
              faults.push("clipped " + label);
            if (node.matches("button,a") && box.height < 44)
              faults.push("short " + label);
            for (const prev of boxes)
              if (
                Math.min(prev.bottom, box.bottom) >
                  Math.max(prev.top, box.top) + 1 &&
                Math.min(prev.right, box.right) >
                  Math.max(prev.left, box.left) + 1
              )
                faults.push("overlap " + label);
            boxes.push(box);
            for (const part of node.childNodes)
              if (
                part.nodeType === 3 &&
                part.textContent.trim() &&
                node.matches("dt,dd,button")
              ) {
                const range = new Range();
                range.selectNodeContents(part);
                if (range.getClientRects().length > 1)
                  faults.push("split " + part.textContent.trim());
              }
          }
        }
        for (const group of document.querySelectorAll("[data-research-nav]")) {
          const nav = group.getBoundingClientRect();
          if (!nav.width) continue;
          const active = group
            .querySelector(
              ':scope > :is([aria-current="page"],[aria-pressed="true"])',
            )
            ?.getBoundingClientRect();
          if (
            (group.dataset.researchNav === "primary"
              ? nav.height > 152 || group.scrollWidth > group.clientWidth + 1
              : nav.height > 56) ||
            (active &&
              (active.left < nav.left - 1 ||
                active.right > nav.right + 1 ||
                active.height < 44))
          )
            faults.push("wrapped navigation or clipped selection");
        }
        return faults;
      });
      assert.deepEqual(faults, [], width + "px " + faults.join(", "));
    };
    await page.goto(origin + "/preview/portfolio", {
      waitUntil: "domcontentloaded",
      timeout: 120000,
    });
    const group = page.locator("ul[aria-label='Portfolio holdings']");
    await group.waitFor();
    for (const width of [320, 360, 375, 390, 402, 430, 600]) await check(width);
    await check(402);
    const filters = page.locator('button[aria-controls="holding-controls"]');
    await filters.tap();
    const sort = page.getByLabel("Sort portfolio holdings");
    for (const width of [320, 375, 402, 430, 600, 820, 402]) {
      await check(width);
      const controls = await page
        .locator("#holding-controls select, #holding-controls input")
        .evaluateAll((els) =>
          els.map((e) => {
            const { left, right, top, bottom, width, height } =
              e.getBoundingClientRect();
            return {
              left,
              right,
              top,
              bottom,
              width,
              height,
              label: e.getAttribute("aria-label"),
            };
          }),
        );
      assert.equal(controls.length, 4);
      for (const [i, a] of controls.entries()) {
        assert(
          a.width >= 145 && a.height >= 42 && a.left >= 0 && a.right <= width,
          JSON.stringify({ width, a }),
        );
        for (const b of controls.slice(i + 1)) {
          assert(
            a.bottom <= b.top ||
              b.bottom <= a.top ||
              a.left >= b.right ||
              a.right <= b.left,
            JSON.stringify({ width, a, b }),
          );
        }
      }
    }
    console.log(
      "Search, Pace, sort and quote timing stay separate at six widths",
    );
    await sort.selectOption("ticker");
    const ticker = group.locator("li a strong").first();
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="Portfolio holdings"] li a strong')
          ?.textContent === "AAPL",
    );
    assert.equal(await ticker.textContent(), "AAPL");
    await sort.selectOption("ticker-desc");
    assert.equal(await ticker.textContent(), "NVDA");
    for (const width of [320, 402]) await check(width);
    await filters.tap();
    await page.setViewportSize({ width: 1440, height: 930 });
    const header = page.locator('[data-sort-holding="value"]');
    await header.click();
    assert.equal(
      await header.locator("..").getAttribute("aria-sort"),
      "descending",
    );
    await header.click();
    assert.equal(
      await header.locator("..").getAttribute("aria-sort"),
      "ascending",
    );
    await header.click();
    await check(402);
    console.log("Mobile and desktop sorting passed");
    for (const prefix of ["Manage MSFT purchases", "Add purchase for MSFT"]) {
      await page
        .locator('[data-holding-actions] button[aria-label^="' + prefix + '"]')
        .tap();
      await page.locator("dialog[open]").first().waitFor();
      await page.keyboard.press("Escape");
      await page.locator("dialog[open]").first().waitFor({ state: "hidden" });
    }
    console.log("Holding cards and both dialogs passed");
    await page.goto(origin + "/preview/research/APP", {
      waitUntil: "domcontentloaded",
      timeout: 120000,
    });
    const bar = page.locator('[data-research-nav="primary"]');
    await bar.waitFor();
    assert.equal(await bar.locator("button:visible").count(), 9);
    assert.equal(await bar.locator("[data-rail-edge]").count(), 0);
    assert.equal(
      (await bar.locator('[aria-current="page"]').innerText()).trim(),
      "Overview",
    );
    const mobile = page.locator('nav[aria-label="Mobile navigation"]');
    assert.equal(await mobile.locator("a:visible").count(), 5);
    assert.equal(await mobile.locator("button").count(), 0);
    const askCompany = page.locator(
      '#auryn-ask-header-slot button[aria-label="Ask AURYN about APP"]',
    );
    await askCompany.tap();
    await page
      .locator('dialog[open][aria-labelledby="ask-auryn-heading"]')
      .waitFor();
    await page.keyboard.press("Escape");
    await page.locator("dialog[open]").waitFor({ state: "hidden" });
    console.log(
      "All nine company destinations, five stable mobile tabs and company Ask passed",
    );
    const mast = page.locator("[data-stock-summary]");
    const more = mast.getByRole("button", {
      name: "Quote details",
      exact: true,
    });
    const uniqueRange = async () => {
      assert.equal(await mast.locator("[data-closing-range]").count(), 1);
      assert.equal(
        ((await mast.innerText()).match(/closing range/gi) || []).length,
        1,
      );
      const bounds = await mast.boundingBox();
      const rail = await bar.boundingBox();
      assert(
        rail.y >= bounds.y + bounds.height + 3,
        "Company quote and navigation need separate space",
      );
    };
    await uniqueRange();
    await more.tap();
    await mast.locator("#quote-facts").waitFor();
    for (const width of [320, 375, 402, 430]) {
      await check(width);
      await uniqueRange();
    }
    for (const label of ["About Closing range", "About Quote details"]) {
      const button = mast.getByRole("button", { name: label, exact: true });
      await button.tap();
      await page.locator("dialog[open]").waitFor();
      await page.keyboard.press("Escape");
      await page.locator("dialog[open]").waitFor({ state: "hidden" });
      assert(await button.evaluate((b) => document.activeElement === b));
    }
    await more.tap();
    await mast.locator("#quote-facts").waitFor({ state: "hidden" });
    await uniqueRange();
    console.log(
      "One range, distinct navigation and keyboard focus return passed",
    );
    const verdict = async () => {
      const heading = page.locator("[data-scenario-basis]:visible");
      await heading.waitFor();
      return {
        basis: await heading.getAttribute("data-scenario-basis"),
        status:
          (await heading.innerText()).match(
            /Undervalued|Overvalued|Fairly valued|Near fair value|High sensitivity/i,
          )?.[0] || null,
      };
    };
    const initial = await verdict();
    assert.ok(initial.status, "APP sample must have a model assessment");
    for (const name of [
      "Pace",
      "Forecasts",
      "Financials",
      "Valuation",
      "Ownership",
      "Activity",
      "Charts",
      "Options",
      "Overview",
    ]) {
      const tab = bar.getByRole("button", { name, exact: true });
      await tab.tap();
      await bar
        .locator('[aria-current="page"]')
        .filter({ hasText: name })
        .waitFor();
      await page.waitForTimeout(530);
      await check(320);
      await check(402);
      if (name === "Valuation" || name === "Overview")
        assert.deepEqual(await verdict(), initial);
      console.log(name + " passed");
    }
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  try {
    await verify(browser, process.argv[2] || 3000);
  } finally {
    await browser.close();
  }
}
