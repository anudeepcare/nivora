"""Run from repository root against the loopback build in RELEASE-CURRENT.md.

Only localhost assets are loaded. All application API requests, account data
and market responses use synthetic fixtures, including unsupported requests.
"""

import asyncio, sys, json, base64, time, os, subprocess
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.async_api import async_playwright

port = int(sys.argv[1]) if len(sys.argv) > 1 else 3000
url = f"http://127.0.0.1:{port}"
audit = Path(__file__).with_name("measure-mobile-grids.js").read_text()
d = json.loads(
    subprocess.check_output(
        [
            "node",
            "--experimental-strip-types",
            "--input-type=module",
            "-e",
            "import {demoData} from './tests/fixtures/demo.ts';console.log(JSON.stringify(demoData))",
        ]
    )
)
rs = d["research"]
w = d["workspace"]
w["positions"][0].update(quantity=10987, cost=701)
w["positions"][1].update(quantity=3567)
apiaccess = {
    "enabled": True,
    "owner": True,
    "preview": None,
    "plan": "pro",
    "sampleOnly": False,
    "admitted": True,
    "source": "owner",
    "features": {
        "overview": True,
        "business": True,
        "financials": True,
        "value": True,
        "technicals": True,
        "analysts": True,
        "news": True,
        "advanced": True,
        "options": True,
        "portfolio": True,
        "home": True,
        "ai": True,
        "longHistory": True,
    },
    "limits": {"research": -1, "watchlist": 50, "ai": 10},
    "grantUntil": None,
    "paidUntil": None,
    "billingReady": False,
}


async def run():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.getenv("AURYN_CHROMIUM_PATH"))
        ctx = await b.new_context(
            viewport={"width": 402, "height": 874},
            has_touch=True,
            is_mobile=True,
            service_workers="block",
            reduced_motion="no-preference",
        )
        await ctx.add_cookies(
            [
                dict(
                    name="sb-auryntest-auth-token",
                    value="base64-"
                    + base64.urlsafe_b64encode(
                        json.dumps(
                            dict(
                                access_token="fixture",
                                refresh_token="test",
                                expires_at=int(time.time()) + 86400,
                                user=dict(
                                    id="qa-owner", email="preview@example.invalid"
                                ),
                            )
                        ).encode()
                    )
                    .decode()
                    .rstrip("="),
                    url=url,
                )
            ]
        )
        pg = await ctx.new_page()
        pg.set_default_timeout(6500)
        issues = []
        pg.on("pageerror", lambda e: issues.append(str(e)))
        log = []

        async def mock(route):
            req = route.request
            u = urlparse(req.url)
            q = parse_qs(u.query)
            path = u.path
            if u.netloc != f"127.0.0.1:{port}":
                if u.hostname == "auryntest.supabase.co":
                    return await route.fulfill(
                        json=dict(id="qa-owner", email="preview@example.invalid")
                    )
                return await route.abort()
            if "_rsc" in req.url:
                await asyncio.sleep(0.18)
            if not path.startswith("/api/"):
                return await route.continue_()
            k = path[5:]
            sym = k.split("/")[-1]
            res = None
            log.append(k)
            if k == "access":
                res = apiaccess
            elif k == "workspace":
                res = w
            elif k == "provider-status":
                res = {"marketProvider": "none"}
            elif k == "quotes":
                res = {
                    s: dict(
                        company={**rs.get(s, rs["MSFT"])["company"], "symbol": s},
                        quote=rs.get(s, rs["MSFT"])["quote"],
                    )
                    for s in q.get("symbols", [""])[0].split(",")
                }
            elif k.startswith("chart/"):
                res = {
                    "candles": rs.get(sym, rs["AAPL"])["history"][
                        -(24 if q.get("range") == ["1M"] else 540) :
                    ],
                    "source": "Fixture",
                }
            elif k.startswith("research/"):
                await asyncio.sleep(0.9 if sym == "AAPL" else 0.35)
                res = rs.get(sym)
            elif k == "search":
                res = {
                    "results": [
                        r["company"]
                        for r in rs.values()
                        if q["q"][0].upper() in r["company"]["symbol"]
                    ]
                }
            elif k == "home-feed":
                res = d["homeFeed"]
            elif k == "alerts":
                res = dict(events=[])
            elif k == "account-balances":
                res = dict(balances=None)
            elif k == "documents":
                res = dict(documents=[])
            elif k == "transactions":
                res = dict(rows=[], revision=0, updated_at=None)
            elif k == "account-history/jobs":
                res = dict(result=None)
            elif k == "global-earnings":
                res = dict(
                    retrievedAt="2026-12-13T18:00:00Z",
                    omitted=0,
                    windowStart="2026-12-13",
                    windowEnd="2026-12-26",
                    events=[
                        dict(
                            ticker=s,
                            company=r["company"]["name"] + " Long Company Name",
                            date="2026-12-15",
                            session="after_close",
                            confirmed=True,
                            quarter="2026 Q3",
                            eps=-0.78,
                            revenue=712345678,
                            callTime="2026-12-15T18:00:00Z",
                        )
                        for s, r in rs.items()
                    ],
                )
            elif k == "market-summary":
                res = dict(
                    generatedAt="2026-12-13T18:00:00Z",
                    receivedAt="2026-12-13T19:00:00Z",
                    servedAt="2026-12-13T19:01:00Z",
                    headline="Market breadth was mixed in the last session. The Nasdaq finished higher, while the Dow fell.",
                    expandedContent="Test",
                )
            elif k == "market-trackers":
                res = (
                    {"data": [dict(id="market-heatmap", name="Market heatmap")]}
                    if not q
                    else dict(
                        data=dict(
                            id="market-heatmap",
                            name="Market heatmap",
                            totalCount=6,
                            headline=[],
                            withheld=[],
                            description="Test",
                            asOf="2026-12-11",
                            rows=[
                                dict(
                                    id=s,
                                    name=r["company"]["name"],
                                    researchSymbol=s,
                                    metrics=[
                                        dict(
                                            label="Price change",
                                            value=-2.5,
                                            unit="percent",
                                            flags=[],
                                        ),
                                        dict(
                                            label="Delayed price",
                                            value=1234567,
                                            unit="usd",
                                            flags=[],
                                        ),
                                    ],
                                )
                                for s, r in rs.items()
                            ],
                        ),
                        retrievedAt="2026-12-13T18:00:00Z",
                    )
                )
            elif k == "market-insider":
                res = dict(
                    receivedAt="2026-12-13T18:00:00Z",
                    buys=[
                        dict(
                            ticker=s,
                            companyName=r["company"]["name"] + " Technologies, Inc.",
                            totalValue=624999971,
                            totalShares=4156414,
                            insiderCount=1,
                            tradeCount=4,
                            latestDate="2026-11-25",
                            latestInsider="Sample Advisors LP",
                            latestTitle="Director, 10% Owner",
                        )
                        for s, r in rs.items()
                    ],
                    sells=[],
                    omitted=0,
                )
            elif k == "earnings-analysis":
                res = dict(
                    retrievedAt="2026-12-13T18:00:00Z",
                    windowStart="2026-12-06",
                    windowEnd="2026-12-13",
                    upcoming=[],
                    rows=[
                        dict(
                            ticker=s,
                            eps=None,
                            estimate=None,
                            surprisePct=None,
                            movePct=None,
                            date="2026-12-10",
                            period="Q3 FY2027",
                            headline="An example quarterly report with an extended headline to check how the editorial summary and longer currency values such as $778.1 million wrap.",
                            generatedAt="2026-12-11T18:00:00Z",
                        )
                        for s in rs
                    ],
                )
            elif k.startswith("research-context/") and q.get("kind") == ["peers"]:
                res = {
                    "symbol": sym,
                    "classification": "Test",
                    "field": "industry",
                    "candidates": [r["company"] for s, r in rs.items() if s != sym],
                }
            return await route.fulfill(
                status=200 if res is not None else 503,
                json=res if res is not None else {"error": "Waiting for coverage."},
            )

        await ctx.route("**/*", mock)

        async def visit(path, selector):
            log.clear()
            await pg.goto(url + "/" + path)
            await pg.locator(selector).first.wait_for()
            await pg.evaluate("document.fonts.ready")
            await pg.wait_for_timeout(700)

        async def scan(name):
            # Rotate the same live page, then return to portrait.
            sizes = [(w, 874) for w in (320, 375, 402, 430, 600)]
            for x, y in [(768, 1024), (820, 1180), (834, 1194), (1024, 1366)]:
                sizes.extend([(x, y), (y, x)])
            for width, height in sizes + [(834, 1194)]:
                await pg.set_viewport_size(dict(width=width, height=height))
                await pg.wait_for_timeout(120)
                result = await pg.evaluate(audit)
                if name == "portfolio" and width <= 860:
                    # Panels may be cousins in different wrappers, even when
                    # their edges touch on screen. Check the rendered boundary.
                    spacing = await pg.evaluate("""() => {
                      const tabs = document.querySelector('.portfolio-sections');
                      const card = document.querySelector('[data-atlas="wealth"]');
                      const rows = document.querySelector('#portfolio-holdings');
                      const gap = card.getBoundingClientRect().top - tabs.getBoundingClientRect().bottom;
                      const below = rows.getBoundingClientRect().top - card.getBoundingClientRect().bottom;
                      return {gap, below, divider: getComputedStyle(rows).borderTopWidth};
                    }""")
                    if spacing["gap"] < 8 or (spacing["divider"] != "0px" if width < 768 else spacing["below"] < 8):
                        issues.append([name, width, spacing])
                if any(result):
                    issues.append([name, width, result])
            await pg.set_viewport_size(dict(width=402, height=874))
            print("Checked", name)

        assert json.loads(Path("public/manifest.webmanifest").read_text()).get("orientation", "any") == "any"
        await visit("research", "[data-atlas=library]")
        await scan("Saved companies")
        await pg.locator('a[href*="/research/MSFT"]:visible').first.click()
        await pg.locator(".approved-research-page").wait_for()
        assert log.count("research/MSFT") == 1, log
        await scan("Research")
        picker = pg.get_by_label("Research company", exact=True)
        await picker.select_option("AAPL")
        await pg.wait_for_timeout(50)
        await picker.select_option("NVDA")
        await pg.wait_for_timeout(1600)
        assert (
            await picker.input_value() == "NVDA"
            and "NVIDIA" in await pg.locator("h1").first.inner_text()
        )
        for tab, target in [("Pace", ".policy-rules"), ("Indicators", "[data-series-board] article")]:
            await pg.get_by_label("Research section", exact=True).select_option(label=tab, force=True)
            await pg.locator(target).first.wait_for()
            await scan(tab)
        for path, selector in [
            ("overview", "[data-atlas=moves]"),
            ("watchlist", "[data-atlas=watchlist]"),
            ("portfolio", "[data-atlas=wealth]"),
        ]:
            await visit(path, selector)
            if path == "portfolio":
                assert not any(
                    k.startswith(("chart/", "account-history")) for k in log
                ), log
            await scan(path)
        for key in ("Performance", "Allocation", "Holdings"):
            await pg.get_by_role("button", name=key, exact=True).first.click()
            await pg.wait_for_timeout(600)
            await scan(key)
        for n, name in enumerate(("Record", "Balances", "Add purchase")):
            await pg.locator('[aria-label="Portfolio actions"] button').nth(n).click()
            await pg.locator("dialog[open]").first.wait_for()
            if name == "Record":
                account = pg.locator('dialog[open] input[name="account"]').first
                await account.fill("Rotation test")
            await scan(name)
            if name == "Record":
                assert await account.input_value() == "Rotation test"
            await pg.keyboard.press("Escape")
        await visit("options", 'select[aria-label="Market research view"]')
        for kind in (
            "stocks",
            "earnings",
            "insiders",
            "etfs",
            "trackers",
            "summary",
            "mood",
            "options",
            "indexes",
        ):
            await pg.get_by_label("Market research view", exact=True).select_option(
                kind
            )
            await pg.wait_for_timeout(550)
            await scan(kind)
            if kind == "earnings":
                await pg.get_by_role(
                    "button", name="Recently reported", exact=True
                ).click()
                await pg.wait_for_timeout(450)
                await scan("Reported earnings")
        await visit("terms", "header a.legal-brand")
        await scan("Legal")
        await b.close()
        if issues:
            raise SystemExit(json.dumps(issues, indent=2))


if __name__ == "__main__":
    asyncio.run(run())
