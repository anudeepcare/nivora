"""Build unmodified app. Build isolated fixture copy. Capture native Simulator screens."""
import json, os, plistlib, re, shutil, subprocess, sys, tempfile
from datetime import datetime
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
PAGES = "Home SignIn Signup Reset Today Research Screener Watchlist Portfolio Allocation Chart Atlas Pace Business Value Technicals Analysts Ownership News Indicators Notes Account Members Radar Tools Options Ask Confirm Recovery Password Comparison Strategy Scenarios Monthly Alerts Audit Practice Plans Imports Performance Holding Edit Ledger Transaction Balances Finder Cost Returns Calendar".split()
PAGES += ["Guide"+str(i) for i in range(15)] + ["Market"+str(i) for i in range(9)]
PAGES += [p+"-Deep" for p in "Pace Atlas Business Value Technicals Indicators".split()]
PAGES += [p+"-End" for p in "Pace Atlas Business Technicals".split()]
PAGES += "Preferences Permissions Inbox Validation".split()
PAGES += "FeedReady FeedPartial FeedRestricted FeedMismatch ResearchViews".split()
VARIANTS = ["Home","Signup","Reset","Tools","Radar","ResearchViews","Today","Portfolio","Chart","SignIn","Members","Pace","Business","Options","Research","Account","News","Atlas","Analysts","Value","Technicals"]
RESEARCH_STATES = "IndicatorTrend IndicatorRisk IndicatorFlow Segments Politicians InsiderFilings EmptyCompany PaceVisits".split()
PAGES += RESEARCH_STATES
VARIANTS += RESEARCH_STATES
TEST_NAMES = "testSegments testInsiderFilings testNestedCompany testIndicatorFamilies testPaceVisits testPublicEntry testPublicSignup testResearch testScreen testRecord testTools testCompanyNews testTodayNews testExternalHeadline testExposure testMembers testCases testSearch testVisuals".split()

def promo_matrix():
    # No signed-in account details, support tickets or administration views.
    pages = ["Home","SignIn","Signup","Today","Pace","Chart","Atlas","Analysts","Value","Portfolio"]
    return [(page, "portrait", style) for page in pages for style in ("light", "dark")]

def matrix_for_device():
    if os.environ.get("AURYN_ORIENTATION") not in (None, "portrait", "landscape"):
        raise ValueError("Unknown orientation")
    matrix = [(page, orientation, "light") for orientation in ["portrait","landscape"] for page in PAGES]
    matrix += [(page, "portrait", variant) for variant in ["dark", "large"] for page in VARIANTS]
    if "--promo" in sys.argv:
        return promo_matrix()
    if "--quick" in sys.argv:
        matrix = [x for x in matrix if x[0] in RESEARCH_STATES or x[0] in ("Home","SignIn","Signup","Reset","Today","Portfolio","Chart","Members","Pace","Pace-Deep","Research","Screener","News","Account","Atlas","Value","Radar","Tools","Analysts","Technicals")]
    return [item for item in matrix if not os.getenv("AURYN_ORIENTATION") or item[1]==os.getenv("AURYN_ORIENTATION")]

def research_states():
    """Synthetic records in the shapes returned by the reports, never a real account."""
    when = "2026-10-16T20:00:00Z"
    records = [dict(politicianName="Example Member " + str(index + 1),
                    disclosureDate="2026-09-30", transactionDate="2026-09-01",
                    owner="Spouse" if index % 2 else "Self", chamber="House",
                    transactionType="Purchase" if index % 2 else "Sale",
                    amountRange="$1,001–$15,000", assetDescription="Class A common stock")
               for index in range(14)]
    segments = [dict(member=region, axis="Geographic", concept="Revenue", period="2025-12-31",
                     value=amount, unit="USD")
                for region, amount in [("United States",2827248000),
                                       ("Europe, Middle East and Africa",2653469000),
                                       ("Other markets",0)]]
    # The older year deliberately has a different member and amount. A stale
    # table must not pass by changing only the date in the menu.
    segments.append(dict(member="Australia", axis="Geographic", concept="Revenue",
                         period="2024-12-31", value=1912340000, unit="USD"))
    def outcome(months, gain, downside):
        event = dict(startDate="2024-01-31", endDate={6:"2024-07-31",12:"2025-01-31",24:"2026-01-31"}[months],
                     returnPct=gain, downsidePct=downside)
        return dict(months=months, medianReturn=gain, worstDownside=downside, count=1, events=[event])
    return dict(
        Segments=dict(symbol="APP",kind="segments",rows=segments,conflicts=0,observedAt=when),
        Politicians=dict(symbol="APP",dataset="politicians",commercialDisplay="license-review-required",
                         status="available",retrievedAt=when,data=records),
        InsiderFilings=dict(dataset="insiders", symbol="APP", status="available", data=[
            dict(insiderName="Jordan Lee", insiderTitle="President", sharesTransacted=216684,
                 transactionCode="G", securityTitle="Gift", totalValue=0,
                 transactionDate="2026-09-24", filedDate="2026-09-27"),
            dict(insiderName="Alex Rivera", insiderTitle="Director", sharesTransacted=750,
                 transactionCode="P", securityTitle="Common stock", totalValue=103000,
                 transactionDate="2026-09-13", filedDate="2026-09-15")]),
        NestedCompany=dict(symbol="APP",profile=dict(name="Example Holdings",
                           operations=dict(regions=dict(northAmerica=dict(
                               headquarters=dict(city="Austin",country="United States")))))),
        EmptyCompany=dict(symbol="APP",profile=None,insiders=[],earnings=[],issues=[],
                          retrievedAt=when,source="EODHD"),
        PaceVisits=dict(zone=1,visits=2,months=16,completedVisits=1,medianDuration=12,durationRange=[12,12],
                        outcomes=[outcome(6,82.16,-38.45),outcome(12,415.98,-38.45),outcome(24,1499.47,-38.45)]),
        Signals=dict(technical=dict(asOf="2026-10-16",cci=157.79,williamsR=-4.09,efficiency=0.76,mfi=63.28),
                     professional=dict(count=253,z20=2.27,upPct20=70,upPct60=51.67,var95=6.89,es95=10.19,
                                       var99=12.35,es99=16.2,currentDrawdown=-32.97,drawdownSessions=249,
                                       gapFrequency=12.68,gapFill=35.4,worstDay=-20.12,bestDay=46.27,
                                       skew=1.31,kurtosis=11.35,cmf=-4.25),
                     expanded=dict(adx=25.87,plusDI=33.66,minusDI=13.56,stochasticK=95.91,stochasticD=87.77,obv=-327145283),
                     advanced=dict(relativeVolume=1.26,vwap=214.21,averageDollarVolume=3281732110,anchorDate="2026-04-15")))

def fixtures(folder):
    app = folder / 'Auryn'
    source = app / 'AurynApp.swift'
    src = source.read_text()
    source.write_text((ROOT / 'Review/Simulator.swift').read_text() + '\n' + src[src.index("enum Desk:"):])
    if "--promo" in sys.argv:
        template = source.read_text().replace(".milliseconds(950)", ".milliseconds(2600)")
        assert template.count("ZStack { screen }") == 1
        source.write_text(template.replace('ZStack { screen }', """ZStack { screen }
                .safeAreaInset(edge: .top, spacing: 0) {
                    Text("AURYN  ·  Illustrative data")
                        .font(.caption2.weight(.medium))
                        .foregroundStyle(.primary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 5)
                        .background(.regularMaterial)
                }"""))
    def modify(name, replacements):
        path = app / (name + '.swift')
        text = path.read_text()
        for old, new in replacements.items():
            if text.count(old) != 1:
                raise RuntimeError("Review anchor changed in " + name + ": " + old[:40])
            text = text.replace(old, new)
        path.write_text(text)
    modify('Gate', {'@State private var tab: Desk = .today':
                   '@State private var tab: Desk\n    init(data: Snapshot, reviewTab: Desk = .today) { self.data = data; _tab = State(initialValue: reviewTab) }'})
    src = (app / "Workspace.swift").read_text()
    start = src.index('    func providers() async {')
    end = '\n    }'
    providers = src[start:src.index(end, start) + len(end)]
    client = re.search(r'^    private (?:var|let) auth = Configuration\.client$',src,re.M)
    if not client:
        raise RuntimeError("Cannot isolate authentication in simulator fixture")
    request = src[src.index('        guard let auth, signedIn, let active = snapshot, !active.demo else'):src.index('    func save(')]
    fake = r'''        let value: String
        switch path {
        case "home-feed":
            let tickers = (query["symbols"] ?? "APP").split(separator: ",").map(String.init)
            let headlines = ["How recurring sales changed the margin mix", "Inside the new capital spending plan", "Three questions for the next earnings call", "A closer look at the cash flow statement"]
            let items = tickers.prefix(4).enumerated().map { (i, symbol) in
                ["symbol": symbol, "title": headlines[i], "summary": symbol == "APP" ? "" : "Sample coverage of company developments.", "url": "https://press.example.invalid/" + symbol, "date":"2026-10-16"]
            }
            let obj: [String:Any] = ["news": items, "events": [["symbol":"APP","date":"2026-10-22","kind":"earnings","detail":"Quarterly results"]], "followed":tickers.count, "newsFollowed":tickers.count, "issues":[], "retrievedAt":"2026-10-16T20:00:00Z"]
            return try JSONDecoder().decode(T.self, from: JSONSerialization.data(withJSONObject: obj))
        case "intelligence/APP" where query["dataset"] == "tickerStories":
            value = #"{"data":[{"id":"demo-story","tickers":["APP"],"brokeAt":1792184400,"cluster":{"title":"How recurring sales changed the margin mix","storySource":"ORIGINAL","clusterSize":2}}]}"#
        case "stories/APP/demo-story":
            value = #"{"data":{"id":"demo-story","title":"How recurring sales changed the margin mix","tickers":["APP"],"storySource":"ORIGINAL","summarizedContent":"Sample summary","narrativeBody":"Fictional report."}}"#
        case "news":
            value = #"{"items":[{"title":"Inside the new capital spending plan","summary":"An example summary of company developments.","url":"https://press.example.invalid/APP","date":"2026-10-16"}],"retrievedAt":"2026-10-16T20:00:00Z"}"#
        case "owner/accounts":
            value = #"{"asOf":"2026-10-16T20:00:00Z","partial":false,"accounts":[{"owner":false,"created":"2026-10-16T14:00:00Z","email":"alex@example.invalid","confirmed":true,"methods":["Email"],"membership":{"source":"free"}},{"owner":false,"created":"2026-10-15T14:00:00Z","email":"sam@example.invalid","confirmed":true,"methods":["Google"],"membership":{"source":"complimentary","until":"2026-11-14T14:00:00Z"}}]}"#
        case "earnings-analysis":
            guard let mode = query["view"], ["recent","statistics","ranked"].contains(mode)
            else { throw RequestFailure(code: 422) }
            var payload: [String:Any] = ["view":mode, "retrievedAt":"2026-10-16T20:00:00Z"]
            if mode == "statistics" {
                payload["statistics"] = ["start":"2026-10-12", "events":20, "beatRate":0.6, "coverage":0.8] as [String:Any]
            } else {
                let row: [String:Any] = ["ticker":"APP","company":"Example Research",
                    "date":"2026-10-16","reported":true,"eps":1.25,"estimate":1.00,"surprisePct":25.0]
                payload["rows"] = [row]
            }
            return try JSONDecoder().decode(T.self, from: JSONSerialization.data(withJSONObject: payload))
        case "paper-plans": value = #"{"plans":[],"runs":[]}"#
        case "paper-status": value = #"{"mode":"paper","equity":5000,"buyingPower":2000,"positions":[]}"#
        case "owner/access": value = #"{"config":{"mode":"beta","freeResearch":100,"proResearch":-1,"freeWatchlist":5,"proWatchlist":50,"proAi":10,"rules":{"overview":"free","news":"free","home":"free"}},"enabled":true,"usage":9,"grants":[{"user_id":"5272931b-3e2c-403e-a866-a50a014ace52","email":"sam@example.invalid","cohort":"friends","expires_at":"2030-10-16T20:00:00Z"}],"audit":[]}"#
        case "options-overview": value = #"{"rows":[{"ticker":"APP","volume":1020,"openInterest":750},{"ticker":"MSFT","volume":870,"openInterest":921}]}"#
        case "alternative-indexes": value = #"{"rows":[{"name":"Technology basket","change":1.23},{"name":"Energy basket","change":-1.45}]}"#
        case "pace-record": value = #"{"rows":[{"date":"2026-10-16","symbol":"APP","zone":"P1"}]}"#
        case "transactions": value = #"{"revision":1,"rows":[{"id":"1","account":"Demo","date":"2026-10-16","type":"deposit","symbol":"","quantity":0,"price":0,"amount":5000,"fee":0,"currency":"USD"}]}"#
        case "options/APP": value = #"{OPTIONS_GO_HERE}"#
        case "account-balances": value = #"{"balances":{"margin_debt":100,"managed_value":600}}"#
        case "documents": value = #"{"documents":[]}"#
        case "support": value = #"{"requests":[{"id":"5272931b-3e2c-403e-a866-a50a014ace52","email":"sam@example.invalid","category":"Technical issue","message":"How do I read the completed month?","status":"new","priority":"normal","created_at":"2026-10-16T10:40:00Z"}]}"#
        case "owner/validation": value = #"{"sessions":[{"participant":"EX14","task":"Find monthly Pace","seconds":38,"completed":true}]}"#
        case "owner/handbook": value = #"{"tasks":[{"title":"Review account activity"}]}"#
        case "alerts": value = #"{"events":[{"id":"sample-brief","symbol":"ACCOUNT","title":"Morning briefing","event_key":"digest:demo","detail":"One price alert in the past day.","created_at":"2026-10-16T13:00:00Z"},{"id":"sample-move","symbol":"APP","title":"Sample daily drop","event_key":"day-down:demo","detail":"Illustrative data only.","created_at":"2026-10-15T16:00:00Z"}]}"#
        case "notifications":
            guard body == nil else { throw RequestFailure(code: 403) }
            let email = ProcessInfo.processInfo.environment["AURYN_TEST_EMAIL_READY"] == "1"
            value = #"{"settings":{"automatic":false,"email":\#(email),"digest":false,"portfolioDrop":0,"holdingMoves":false,"portfolioBrief":false,"quiet":false,"start":"22:00","end":"07:00","zone":"America/Chicago","preview":false},"capabilities":{"automatic":true,"email":true,"portfolio":true,"portfolioPreset":true,"ios":false,"web":false,"vapid":""},"devices":[]}"#
        default: throw RequestFailure(code: 503)
        }
        return try JSONDecoder().decode(T.self, from: Data(value.utf8))
    }

'''
    contracts = [dict(id="APP280121"+side[0].upper()+f"{strike*1000:08d}",type=side,strike=strike,expiry="2028-01-21",observed="2026-10-16T20:00:00Z",bid=3.5,ask=3.9,oi=275,volume=38,iv=0.39,delta=0.35 if side=="call" else -0.65,gamma=0.02,theta=-0.006,vega=0.11,multiplier=100,standard=True) for side in ["call","put"] for strike in range(220,331,10)]
    fake = fake.replace("{OPTIONS_GO_HERE}",json.dumps(dict(contracts=contracts,complete=True)))
    # Fictional typed replies for reports that populate when selected.
    stamp = "2026-10-16"
    signal = {"view":{"code":"P1","rawLevel":1},"action":"Watch", "periods":[
        {"key":"forming","date":stamp,"level":1,"code":"P1"},
        {"key":"confirmed","date":"2026-09-30","level":2,"code":"P2"}]}
    replies = {
        "global-earnings":dict(events=[dict(ticker="APP",company="Example Research",date=stamp,session="close",confirmed=True,reported=False)],omitted=0,retrievedAt=stamp,preview=False),
        "market-insider":dict(buys=[dict(ticker="APP",companyName="Example Research",latestDate=stamp,totalShares=25,totalValue=1200,tradeCount=1,insiderCount=1)],sells=[],isPreview=False,receivedAt=stamp,omitted=0),
        "market-summary":dict(headline="Gains broaden into the close",expandedContent="Five of six sample companies rose.",generatedAt=stamp,receivedAt=stamp),
        "market-mood":dict(isPreview=False,partial=False,asOf=stamp,mood=dict(score=65,phase="Steady",sectors=[dict(name="Technology",phase="Steady",score=66)])),
        "market-trackers":dict(data=dict(id="market-session",name="Session",description="Sample market",preview=False,limited=False,withheld=[],headline=[],rows=[dict(id="1",name="Sample",metrics=[dict(label="Change",unit="%",value=2.6,flags=[])])]),retrievedAt=stamp,source="EODHD"),
        "sector-performance":dict(asOf=stamp,rows=[dict(name="Technology",symbol="APP",periods={"1M":dict(change=2.5,relative=1.5)})]),
        "pace-scan":{symbol:dict(signal=signal,entrySignal=signal) for symbol in json.loads((app/'Examples.json').read_text())},
        "search":dict(results=[dict(symbol="APP",name="Example Research")]),
        "stock-screener":dict(matched=1,results=[dict(ticker="APP",name="Example Research",currentPrice=21.0)],source="Sample",retrievedAt=stamp),
        "etf-screener":dict(matched=1,results=[dict(ticker="SPY",name="Sample fund",currentPrice=310.0,expenseRatio=0.08,holdingsCount=500)],source="Sample",retrievedAt=stamp),
    }
    for name in "daily-radar corporate-calendar research-context/APP company-data research-evidence/APP stock-insights options/APP/flow intelligence/APP valuation/APP entity-metric-breakdown/APP analyst-market-activity institutional-flows market-context market-insights us-macro".split():
        replies[name] = dict(data=[dict(name="Example Research",price=210.2)],source="SentiSense",entitlement="unverified",commercialDisplay="license-review-required",status="available",asOf=stamp,isPreview=False)
    cases = "".join('        case "' + name + '": value = #"' + json.dumps(payload) + '"#\n' for name,payload in replies.items())
    fake = fake.replace('        default:',cases+'        default:')
    modify('Workspace', {
        providers: '    func providers() async {}', request:fake,
        client.group(): '    private var auth: SupabaseClient? = nil',
        'var configured: Bool { auth != nil && (environmentVerified || Configuration.identity.isLiveStaging) }': 'var configured: Bool { true }',
        'owner: false, plan: "pro"': 'capabilities: .init(paperTrading:true), owner: true, plan: "owner"',
        'value: true),':'value: true, options: true, ai: true),',
        '    func navigateEntry(_ destination: EntryMode) {':'    func testEntry(_ mode: EntryMode) { entry = mode }\n    func navigateEntry(_ destination: EntryMode) {',
        'business: true, analysts: true': 'business: true, news: true, analysts: true',
        'sampleOnly: true': 'sampleOnly: false',
        # Opening a selected public example needs the normal read-only demo
        # permissions. Direct simulator routes still exercise the owner views.
        'let demo = Snapshot.example': 'let original = Snapshot.example\n        let demo = Snapshot(access: original.access, workspace: original.workspace, demo: symbol != nil)',
        'demo: true)': 'demo: false)',
        '"Sample member"':'"owner@example.invalid"',
        'if snapshot?.demo == true, let bars': 'if let bars'
    })
    modify('Today', {'let now = sample ? (quotes.values.compactMap { $0.date }.max() ?? Date()) : Date()':'let now = Date(timeIntervalSince1970: 1792184400)',
                     'Date.now.formatted(.dateTime.weekday(.abbreviated).month().day())':'"Fri, Oct 16"'})
    modify('Engine', {'if user.demo { report = Datum.examples[symbol] }':'if !Datum.examples[symbol].missing { report = Datum.examples[symbol] }',
                      '(report["demo"].raw as? Bool == true) == user.demo':'report["demo"].raw as? Bool == true'})
    modify('Performance', {'if data.demo { input["asOf"]':'if !data.demo { input["asOf"]'})
    with (app/'Records.swift').open('a') as f:
        f.write('\nstruct TestTransaction: View { var body: some View { RecordTransaction(ledger:Ledger(rows:[],revision:0),finish:{}) } }\n')
    fixture = app/'Examples.json'
    data = json.loads(fixture.read_text())
    stamp = "2026-10-16"
    data["APP"]["evidence"] = dict(source="Simulator fixture", updatedAt=stamp,reportingCurrency="USD",
        ownership=dict(institutions=68.2,insiders=11.8,float=2200000,outstanding=2500000),
        holders=[dict(name="Sample fund "+str(i),date=stamp,shares=230000-i*18000,percent=9-i,change=5-i) for i in range(1,9)],
        consensus=dict(low=215,high=361,target=286,rating=3.8,buy=4,strongBuy=8,hold=3,sell=1,strongSell=1),
        estimates=[dict(date=stamp,period="2027",frequency="Annual",currency="USD",revenue=42000000,revenueLow=38000000,revenueHigh=48000000,eps=4.32,epsLow=3.68,epsHigh=5.10,analysts=7)],
        earnings=[dict(date=f"2026-{i:02}-01",period=f"Q{n}",estimate=1.1+n/10,actual=1+n/8,surprise=1.8) for n,i in enumerate([1,4,7,10],1)])
    # Oldest-first estimates previously surfaced the raw "0q" period in the app.
    data["APP"]["evidence"]["estimates"] += [
        dict(date=day,period="0q",frequency="Quarterly",currency="USD",
             revenue=11000000+j*250000,eps=1+j/10,analysts=8+j)
        for j, day in enumerate(["2021-06-30","2026-09-30","2026-12-31","2027-03-31"])]
    data["SPY"] = data["NVDA"]
    data["QQQ"] = data["AAPL"]
    data["ReviewFixtures"] = research_states()
    fixture.write_text(json.dumps(data))
    # Initial state only. The actual views, input controls and state changes run
    # as shipped. These extensions are absent from the normal app target.
    with (app/"Atlas.swift").open("a") as f:
        f.write("""
extension IndicatorDesk {
    static func review(_ study: CompanyStudy, family: String) -> some View {
        SignalStudio.review(study, family: family)
    }
}
extension SignalStudio {
    static func review(_ study: CompanyStudy, family: String) -> Self {
        var view = Self(study: study, expanded: true)
        view._group = State(initialValue: family)
        return view
    }
}
""")
    with (app/"PaceStudio.swift").open("a") as f:
        f.write("""
extension PaceOutcomes {
    static func review(_ summary: Datum) -> Self {
        var view = Self(summary: summary, zone: 1)
        view._expanded = State<String?>(initialValue: "6")
        return view
    }
}
""")
    path = app/'Workspace.swift' 
    path.write_text(re.sub(r'static let (site|supabaseURL|publishableKey) = .*',r'static let \1 = "https://example.invalid"',path.read_text()))

def sim(*args, env=None, timeout=90):
    return subprocess.check_output(['xcrun', 'simctl', *args], env=env, text=True, timeout=timeout).strip()

def pick(devices, family):
    types = [item for item in devices if item.get('isAvailable') and item.get('deviceTypeIdentifier') and item['name'].startswith(family)]
    if not types: return None
    def rank(item):
        name = item['name']
        return (name=='iPhone 17 Pro' or ('iPad Pro' in name and '11' in name), 'Pro' in name, name)
    return max(types, key=rank)['deviceTypeIdentifier']

def families():
    selected = os.environ.get("AURYN_DEVICE")
    if not selected: return ["iPhone","iPad"]
    if selected not in ("iPhone", "iPad"): raise ValueError("Unknown device family")
    return [selected]

def scroll_tests():
    selected = os.getenv("AURYN_ORIENTATION")
    rotations = ["portrait", "landscape"]
    if selected is not None and selected not in rotations:
        raise ValueError("Unknown orientation")
    return ["testScroll" + rotation.title() + lens for rotation in rotations
            if selected in (None, rotation) for lens in ("Pace", "Atlas")]

def expected_tests():
    if "--scroll" in sys.argv: return scroll_tests()
    if "--promo" in sys.argv: return ["testVisualsPortrait"]
    rotations = sorted({orientation for _, orientation, _ in matrix_for_device()})
    return [name+rotation.title() for name in TEST_NAMES for rotation in rotations]

def verify_summary(summary, expected):
    # A successful xcodebuild alone can hide an empty or skipped test selection.
    if not summary.is_file():
        raise ValueError("Missing XCTest summary")
    result = json.loads(summary.read_text())
    if not isinstance(result, dict) or result.get("passedTests") != len(expected):
        raise ValueError(f"Expected {len(expected)} passing XCTest cases")
    if result.get("failedTests") != 0 or result.get("skippedTests", 0) != 0:
        raise ValueError("XCTest reported failed or skipped tests")

def configure_tests(folder):
    path = folder/'NavigationTests.swift'
    src = path.read_text()
    for rotation in ('portrait', 'landscape'):
        pages = [style+":"+page for page,orient,style in matrix_for_device() if orient == rotation]
        src = src.replace("MATRIX_"+rotation.upper(), "|".join(pages))
    path.write_text(src)

def diagnostics(result, out, family):
    if not result.exists(): return
    for name in ["summary","tests"]:
        try:
            text = subprocess.check_output(["xcrun", "xcresulttool", "get", "test-results", name,
                                            "--path", str(result)], timeout=70,text=True)
            (out/(family+'-'+name+'.json')).write_text(text)
            if name=="summary":
                value = json.loads(text)
                print("UI result",family,value.get("passedTests"),"passed,",value.get("failedTests"),"failed")
                for row in value.get("testFailures",[]):
                    print(row.get("testName"),row.get("failureText"),flush=True)
        except (subprocess.SubprocessError,ValueError) as e:
            print("Read diagnostics in the xcresult.", e)

def collect(root, out, family, model, runtime):
    failures = []
    for page,orientation,style in matrix_for_device():
        name = '-'.join((orientation,style,page))
        stem = family+'-'+name
        try:
            image = root/(name+'.png')
            meta = root/(name+'.txt')
            target = out/(stem+'.png')
            if not image.is_file() or not meta.is_file(): raise RuntimeError('Missing capture')
            shutil.copyfile(image, target)
            item,w,h = meta.read_text().split(',')
            if item != page or min(int(w),int(h))<1 or (int(w)>int(h))!=(orientation=='landscape'):
                raise RuntimeError('Wrong window orientation ('+w+' x '+h+')')
            if target.stat().st_size<4000: raise RuntimeError('Invalid image')
            with (out/'screens.csv').open('a') as file:
                file.write(','.join([stem,w,h,model,runtime])+'\n')
        except (OSError, ValueError, RuntimeError) as error:
            failures.append(stem+" "+str(error))
    print(family,"captures",len(matrix_for_device())-len(failures),"of",len(matrix_for_device()),flush=True)
    return failures

def simulate(product, out):
    scroll = "--scroll" in sys.argv
    bundle = plistlib.loads((product/'Info.plist').read_bytes())['CFBundleIdentifier']
    devices = json.loads(sim('list','devices','available','--json'))['devices']
    versions = sorted([key for key in devices if re.search(r'\.iOS-\d+',key)],
                      key=lambda k:tuple(map(int,re.findall(r'\d+',k))),reverse=True)
    failures = []
    for family in families():
        runtime = next((v for v in versions if pick(devices[v],family)),None)
        if not runtime: raise RuntimeError('Install an iOS Simulator runtime and create a '+family+' simulator in Xcode first.')
        model = pick(devices[runtime], family)
        print('Using', model, runtime, flush=True)
        device = sim('create', 'AURYN screen review', model, runtime)
        try:
            sim('bootstatus',device,'-b',timeout=360)
            result = out/(family+'.xcresult')
            command = ['xcodebuild','-project','Auryn.xcodeproj','-scheme','AURYN Production',
                       '-destination','platform=iOS Simulator,id='+device,'-parallel-testing-enabled','NO',
                       '-derivedDataPath','Derived','-resultBundlePath',str(result),'CODE_SIGNING_ALLOWED=NO']
            orientation = os.getenv("AURYN_ORIENTATION")
            if scroll: command += ['-configuration', 'Release']
            selected = expected_tests()
            if not selected: raise RuntimeError("No tests scheduled for this configuration")
            if scroll or "--promo" in sys.argv or orientation:
                command += ['-only-testing:NavigationTests/NavigationTests/'+name for name in selected]
            print("Measuring scrolling in Release on" if scroll else "Testing one-tap navigation and native layouts on",family,flush=True)
            try:
                subprocess.run(command+['test'],cwd=product.parents[4],check=True,timeout=1800)
            except subprocess.SubprocessError as error:
                failures.append(family+' UI tests '+str(error))
            diagnostics(result,out,family)
            try:
                verify_summary(out/(family+'-summary.json'), selected)
            except (ValueError, OSError) as error:
                failures.append(family+' '+str(error)+'. Check the XCTest result bundle.')
            if scroll: continue
            try:
                documents = Path(sim('get_app_container',device,bundle,'data',timeout=180))/'Documents'
                failures += collect(documents,out,family,model,runtime)
            except subprocess.SubprocessError as error:
                failures.append(family+' missing app container '+str(error))
        finally:
            for action in ['shutdown','delete']:
                try: sim(action,device)
                except subprocess.SubprocessError: print('Check temporary device',device)
    if not scroll:
        inspect = subprocess.run(['xcrun','swift',str(ROOT/'Review/Inspect.swift'),str(out)])
        if inspect.returncode: failures.append("Inspect visibility.csv for OCR and layout issues")
        expected = len(matrix_for_device())*len(families())
        if len(list(out.glob("*.png"))) != expected: failures.append(f"Expected {expected} captures")
    if failures:
        (out/'failures.txt').write_text("\n".join(failures))
        raise RuntimeError("\n".join(failures))

def main():
    scroll = "--scroll" in sys.argv
    if scroll and len(sys.argv) != 2:
        raise ValueError("Use --scroll on its own. Filter with AURYN_DEVICE and AURYN_ORIENTATION.")
    # The existing branch workflow has a separate image review step.
    # XCTest already captures each screen during the first run. Require
    # that same run's output so stale images cannot pass a failed build.
    if "--captures-only" in sys.argv:
        if not os.getenv("GITHUB_RUN_ID"):
            raise RuntimeError("Use the full review command to generate local images")
        out = ROOT/"Captures"/("job-"+os.environ["GITHUB_RUN_ID"]+"-"+os.environ.get("GITHUB_RUN_ATTEMPT","1"))
        paths = [out/f"{family}-{rotation}-{style}-{page}.png" for family in families()
                 for page,rotation,style in matrix_for_device()]
        missing = [path.name for path in paths if not path.is_file() or path.stat().st_size < 4000]
        if missing: raise RuntimeError(f"{len(missing)} missing or invalid images: {missing[:6]}")
        subprocess.run(['xcrun','swift',str(ROOT/'Review/Inspect.swift'),str(out)],check=True)
        print(len(paths), "captures verified from this job")
        return
    destination = "Promotions" if "--promo" in sys.argv else "Captures"
    if scroll: destination = "Captures/Scrolling"
    out = ROOT/destination/datetime.now().strftime('%Y-%m-%d-%H%M%S')
    if "--build-and-test" in sys.argv and os.getenv("GITHUB_RUN_ID"):
        out = ROOT/destination/("job-"+os.environ["GITHUB_RUN_ID"]+"-"+os.environ.get("GITHUB_RUN_ATTEMPT","1"))
        for script in ["ContrastChecks.py","LayoutChecks.py","NewsChecks.py","DisplayChecks.py","SessionChecks.py","QuoteChecks.py","InteractionChecks.py","SeriesChecks.py","PortfolioInteractionChecks.py","DecisionReadoutChecks.py","ReportChecks.py"]:
            subprocess.run([sys.executable,str(ROOT/"Review"/script)],check=True)
    out.mkdir(parents=True)
    if not scroll: (out/'screens.csv').write_text('screen,width,height,device,runtime\n')
    with tempfile.TemporaryDirectory(prefix="AurynReview-") as tmp:
        folder=Path(tmp)
        for name in ['Auryn','Auryn.xcodeproj']:
            shutil.copytree(ROOT/name,folder/name,ignore=shutil.ignore_patterns('xcuserdata'))
        configuration = 'Release' if scroll else 'Debug'
        build=['xcodebuild','-quiet','-IDEBuildingContinueBuildingAfterErrors=YES','-project','Auryn.xcodeproj','-scheme','AURYN Production','-configuration',configuration,
               '-destination','generic/platform=iOS Simulator','-derivedDataPath','Derived','CODE_SIGNING_ALLOWED=NO','ONLY_ACTIVE_ARCH=YES','ARCHS='+os.uname().machine,'build']
        print("Building the application. The first build needs internet for Swift packages.",flush=True)
        subprocess.run(build,cwd=folder,check=True)
        print("App compiled. Building the review copy.",flush=True)
        fixtures(folder)
        from install_tests import install
        install(folder, scroll=scroll)
        configure_tests(folder)
        simulate(folder/'Derived/Build/Products'/f'{configuration}-iphonesimulator'/'Auryn.app',out)
    print('Open the .xcresult bundles in Xcode to review scroll measurements:' if scroll else 'Open the PNG files to inspect content and layout:',out)
    if not os.environ.get("CI"): subprocess.run(['open',str(out)])

if __name__ == "__main__": main()
