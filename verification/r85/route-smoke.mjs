// Run with a Playwright Chromium Browser against an isolated demo server.
import fs from "node:fs";
import assert from "node:assert/strict";
const paths = JSON.parse(
  fs.readFileSync(new URL("./paths.json", import.meta.url)),
);
export async function checkRoutes(browser, port) {
  assert.match(String(port), /^\d{1,5}$/);
  const origin = "http://127.0.0.1:" + port;
  const report = [];
  const work = paths.slice();
  async function run() {
    const page = await browser.newPage({
      viewport: { width: 402, height: 874 },
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    await page.route("**/*", (route) =>
      route
        .request()
        .url()
        .startsWith(origin + "/")
        ? route.continue()
        : route.abort(),
    );
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.name));
    try {
      while (work.length) {
        const path = work.shift();
        errors.length = 0;
        await page.setViewportSize({ width: 402, height: 874 });
        const response = await page.goto(origin + path, {
          waitUntil: "load",
          timeout: 120000,
        });
        const status = response?.status();
        const populated = [
          "/preview/research/APP",
          "/preview/research/IREN",
        ].includes(path);
        if (populated) {
          await page
            .locator("[data-stock-summary]")
            .first()
            .waitFor({ timeout: 30000 });
        }
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(460);
        for (const width of [402, 320, 820, 1440]) {
          await page.setViewportSize({
            width,
            height: width < 480 ? 844 : 940,
          });
          await page.waitForTimeout(160);
          const info = await page.evaluate(() => {
            const visible = (e) => !!e.offsetWidth && !!e.offsetHeight;
            const title = [
              ...document.querySelectorAll("main h1,main h2,h1,h2"),
            ].filter(visible)[0]?.innerText;
            return {
              overflow: Math.max(
                0,
                document.documentElement.scrollWidth - innerWidth,
              ),
              title: title?.slice(0, 64) ?? null,
              tables: [...document.querySelectorAll("table")].filter(visible)
                .length,
              content: document.body.innerText.trim().length > 20,
              closingRanges: [
                ...document.querySelectorAll("[data-closing-range]"),
              ].filter(visible).length,
              rangeCount: [
                ...document.querySelectorAll("[data-stock-summary]"),
              ].filter(visible).length,
            };
          });
          const pass =
            info.content &&
            status === (path === "/this-is-an-unknown-page" ? 404 : 200) &&
            !errors.length &&
            info.overflow <= 1 &&
            info.rangeCount <= 1 &&
            info.closingRanges <= 1 &&
            (!populated || (info.rangeCount === 1 && info.closingRanges === 1));
          if (!pass) {
            console.log(
              "Layout issue",
              path,
              width,
              JSON.stringify(info),
              errors,
            );
          }
          report.push({
            path,
            width,
            status,
            ...info,
            errors: [...errors],
            pass,
          });
        }
        console.log(
          path,
          status,
          report.filter((x) => x.path === path && !x.pass).length,
        );
      }
    } finally {
      await page.close();
    }
  }
  await Promise.all([run(), run()]);
  report.sort((a, b) => a.path.localeCompare(b.path) || a.width - b.width);
  fs.writeFileSync(
    new URL("./routes.json", import.meta.url),
    JSON.stringify(report, null, 2) + "\n",
  );
  assert.equal(report.length, paths.length * 4);
  assert.equal(report.filter((x) => !x.pass).length, 0);
}
