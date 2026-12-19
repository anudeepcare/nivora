"""Build unmodified app. Build isolated fixture copy. Capture native Simulator screens."""
import json, os, pathlib, plistlib, re, shutil, subprocess, sys, tempfile, time
from datetime import datetime
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
PAGES = "Home SignIn Signup Reset Today Research Screener Watchlist Portfolio Allocation Chart Atlas Pace Business Value Technicals Analysts Ownership News Indicators Notes Account Members Radar Tools Options Ask Confirm Recovery Password Comparison Scenarios Monthly Alerts Audit Practice Plans Imports Performance Holding Edit Ledger Transaction Balances Finder Cost Returns Calendar".split()
PAGES += ["Guide"+str(i) for i in range(15)] + ["Market"+str(i) for i in range(9)]
PAGES += [p+"-Deep" for p in "Pace Atlas Business Value Technicals Indicators".split()]
PAGES += [p+"-End" for p in "Pace Atlas Business Technicals".split()]
PAGES += "Preferences Permissions Inbox Validation".split()
PAGES += "FeedReady FeedPartial FeedRestricted FeedMismatch ResearchViews".split()
VARIANTS = ["Tools","Radar","ResearchViews","Today","Portfolio","Chart","SignIn","Members","Pace","Business","Options","Research","Account"]
def matrix_for_device():
    matrix = [(page, orientation, "light") for orientation in ["portrait","landscape"] for page in PAGES]
    matrix += [(page, "portrait", variant) for variant in ["dark", "large"] for page in VARIANTS]
    if "--quick" in sys.argv:
        matrix = [x for x in matrix if x[0] in ("Home","SignIn","Today","Portfolio","Chart","Members","Pace","Pace-Deep","Research","Screener","News","Account","Atlas","Value","Radar")]
    return [item for item in matrix if not os.getenv("AURYN_ORIENTATION") or item[1]==os.getenv("AURYN_ORIENTATION")]

def fixtures(folder):
    app = folder / 'Auryn'
    source = app / 'AurynApp.swift'
    src = source.read_text()
    source.write_text((ROOT / 'Review/Simulator.swift').read_text() + '\n' + src[src.index("enum Desk:"):])
    def modify(name, replacements):
        path = app / (name + '.swift')
        text = path.read_text()
        for old, new in replacements.items():
            if text.count(old) != 1:
                raise RuntimeError("Review anchor changed in " + name + ": " + old[:40])
            text = text.replace(old, new)
        path.write_text(text)
    modify('Gate', {'@State private var tab: Desk = .today':
                   '@State private var tab = Desk(rawValue: ProcessInfo.processInfo.environment["AURYN_REVIEW"] ?? "") ?? .today'})
    src = (app / "Workspace.swift").read_text()
    providers = src[src.index('    func providers() async {'):src.index('    private func clearIntent()')]
    request = src[src.index('        guard let auth, signedIn, let active = snapshot, !active.demo else'):src.index('    func save(')]
    fake = '''        let value: String
        switch path {
        case "home-feed":
            let tickers = (query["symbols"] ?? "APP").split(separator: ",").map(String.init)
            let headlines = ["How recurring sales changed the margin mix", "Inside the new capital spending plan", "Three questions for the next earnings call", "A closer look at the cash flow statement"]
            let items = tickers.prefix(4).enumerated().map { (i, symbol) in
                ["symbol": symbol, "title": headlines[i], "url": "https://press.example.invalid/" + symbol, "date":"2026-10-16"]
            }
            let obj: [String:Any] = ["news": items, "events": [["symbol":"APP","date":"2026-10-22","kind":"earnings","detail":"Quarterly results"]], "followed":tickers.count, "newsFollowed":tickers.count, "issues":[], "retrievedAt":"2026-10-16T20:00:00Z"]
            return try JSONDecoder().decode(T.self, from: JSONSerialization.data(withJSONObject: obj))
        case "intelligence/APP" where query["dataset"] == "tickerStories":
            value = #"{"data":[{"id":"demo-story","tickers":["APP"],"brokeAt":1792184400,"cluster":{"title":"How recurring sales changed the margin mix","storySource":"ORIGINAL","clusterSize":2}}]}"#
        case "stories/APP/demo-story":
            value = #"{"data":{"id":"demo-story","title":"How recurring sales changed the margin mix","tickers":["APP"],"storySource":"ORIGINAL","summarizedContent":"Sample summary","narrativeBody":"Fictional report."}}"#
        case "owner/accounts":
            value = #"{"asOf":"2026-10-16T20:00:00Z","partial":false,"accounts":[{"owner":false,"created":"2026-10-16T14:00:00Z","email":"alex@example.invalid","confirmed":true,"methods":["Email"],"membership":{"source":"free"}},{"owner":false,"created":"2026-10-15T14:00:00Z","email":"sam@example.invalid","confirmed":true,"methods":["Google"],"membership":{"source":"complimentary","until":"2026-11-14T14:00:00Z"}}]}"#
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
        case "alerts": value = #"{"events":[]}"#
        default: throw RequestFailure(code: 503)
        }
        return try JSONDecoder().decode(T.self, from: Data(value.utf8))
    }

'''
    contracts = [dict(id=side+str(strike),type=side,strike=strike,expiry="2028-01-21",observed="2026-10-16T20:00:00Z",bid=3.5,ask=3.9,oi=275,volume=38,iv=0.39,delta=0.35 if side=="call" else -0.65,gamma=0.02,theta=-0.006,vega=0.11,multiplier=100,standard=True) for side in ["call","put"] for strike in range(220,331,10)]
    fake = fake.replace("{OPTIONS_GO_HERE}",json.dumps(dict(contracts=contracts,complete=True)))
    # Fictional typed replies for reports that populate when selected.
    stamp = "2026-10-16"
    signal = {"view":{"code":"P1","rawLevel":1},"action":"Watch"}
    replies = {
        "global-earnings":dict(events=[dict(ticker="APP",company="Example Research",date=stamp,session="close",confirmed=True,reported=False)],omitted=0,retrievedAt=stamp,preview=False),
        "market-insider":dict(buys=[dict(ticker="APP",companyName="Example Research",latestDate=stamp,totalShares=25,totalValue=1200,tradeCount=1,insiderCount=1)],sells=[],isPreview=False,receivedAt=stamp,omitted=0),
        "market-summary":dict(headline="Gains broaden into the close",expandedContent="Five of six sample companies rose.",generatedAt=stamp,receivedAt=stamp),
        "market-mood":dict(isPreview=False,partial=False,asOf=stamp,mood=dict(score=65,phase="Steady",sectors=[dict(name="Technology",phase="Steady",score=66)])),
        "market-trackers":dict(data=dict(id="market-session",name="Session",description="Sample market",preview=False,limited=False,withheld=[],headline=[],rows=[dict(id="1",name="Sample",metrics=[dict(label="Change",unit="%",value=2.6,flags=[])])]),retrievedAt=stamp,source="EODHD"),
        "sector-performance":dict(asOf=stamp,rows=[dict(name="Technology",symbol="APP",periods={"1M":dict(change=2.5,relative=1.5)})]),
        "pace-scan":{symbol:dict(signal=signal,entrySignal=signal) for symbol in json.loads((app/'Examples.json').read_text())},
        "earnings-analysis":dict(statistics=dict(start=stamp,events=20,beatRate=.6),rows=[dict(ticker="APP",company="Sample",date=stamp,reported=True)]),
        "search":dict(results=[dict(symbol="APP",name="Example Research")]),
        "stock-screener":dict(matched=1,results=[dict(ticker="APP",name="Example Research",currentPrice=21.0)],source="Sample",retrievedAt=stamp),
        "etf-screener":dict(matched=1,results=[dict(ticker="SPY",name="Sample fund",currentPrice=310.0)],source="Sample",retrievedAt=stamp),
    }
    for name in "daily-radar corporate-calendar research-context/APP company-data research-evidence/APP stock-insights options/APP/flow intelligence/APP valuation/APP entity-metric-breakdown/APP analyst-market-activity institutional-flows market-context market-insights us-macro".split():
        replies[name] = dict(data=[dict(name="Example Research",price=210.2)],source="SentiSense",entitlement="unverified",commercialDisplay="license-review-required",status="available",asOf=stamp,isPreview=False)
    cases = "".join('        case "' + name + '": value = #"' + json.dumps(payload) + '"#\n' for name,payload in replies.items())
    fake = fake.replace('        default:',cases+'        default:')
    modify('Workspace', {
        providers: '    func providers() async {}\n\n', request:fake,
        'private let auth = Configuration.client': 'private let auth: SupabaseClient? = nil',
        'var configured: Bool { auth != nil }': 'var configured: Bool { true }',
        'owner: false, plan: "pro"': 'capabilities: .init(paperTrading:true), owner: true, plan: "owner"',
        'value: true),':'value: true, options: true, ai: true),',
        '    func navigateEntry(_ destination: EntryMode) {':'    func testEntry(_ mode: EntryMode) { entry = mode }\n    func navigateEntry(_ destination: EntryMode) {',
        'business: true, analysts: true': 'business: true, news: true, analysts: true',
        'sampleOnly: true': 'sampleOnly: false',
        'demo: true)': 'demo: false)',
        '"Sample member"':'"owner@example.invalid"',
        'if snapshot?.demo == true, let bars': 'if let bars'
    })
    modify('Today', {'let now = sample ? (quotes.values.compactMap { $0.date }.max() ?? Date()) : Date()':'let now = Date(timeIntervalSince1970: 1792184400)',
                     'Date.now.formatted(.dateTime.weekday(.abbreviated).month().day())':'"Fri, Oct 16"'})
    modify('Engine', {'if user.demo { report = Datum.examples[symbol] }':'if !user.demo { report = Datum.examples[symbol] }',
                      '(report["demo"].raw as? Bool == true) == user.demo':'report["demo"].raw as? Bool == true'})
    modify('PaceStudio', {'                if data.demo {':'                if !data.demo {'})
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
    data["SPY"] = data["NVDA"]
    data["QQQ"] = data["AAPL"]
    fixture.write_text(json.dumps(data))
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

def simulate(product, out):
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
            sim('boot', device)
            sim('bootstatus',device,timeout=220)
            if '--captures-only' not in sys.argv:
                try:
                    command = ['xcodebuild','-quiet','-project','Auryn.xcodeproj','-scheme','Auryn',
                        '-destination','platform=iOS Simulator,id='+device,'-parallel-testing-enabled','NO',
                        '-derivedDataPath','Derived','-resultBundlePath',str(out/(family+'.xcresult')),
                        'CODE_SIGNING_ALLOWED=NO','test']
                    if os.getenv('AURYN_ORIENTATION'):
                        command.insert(-1,'-only-testing:NavigationTests/NavigationTests/testOneTap'+os.environ["AURYN_ORIENTATION"].title())
                    print("Testing one-tap navigation on",family,flush=True)
                    subprocess.run(command,cwd=product.parents[4],check=True,timeout=600)
                except subprocess.SubprocessError as error:
                    failures.append(family+' UI tests '+str(error))
                    (out/'failures.txt').write_text("\n".join(failures))
                if os.environ.get("CI"):
                    print("Finished navigation checks",flush=True)
            if '--build-and-test' in sys.argv:
                continue
            sim('install',device,str(product))
            ready = Path(sim('get_app_container',device,bundle,'data')) / 'Documents/review-ready.txt'
            matrix = matrix_for_device()
            consecutive_startup_failures = 0
            for page,orientation,style in matrix:
                stem = '-'.join((family,orientation,style,page))
                print(stem, flush=True)
                try:
                    alternate = ready.with_name("review-window.png")
                    for path in [ready, alternate]:
                        if path.exists(): path.unlink()
                    env = dict(os.environ, SIMCTL_CHILD_AURYN_REVIEW=page,
                               SIMCTL_CHILD_AURYN_WIDE=str(int(orientation=='landscape')),
                               SIMCTL_CHILD_AURYN_DARK=str(int(style=='dark')),
                               SIMCTL_CHILD_AURYN_LARGE=str(int(style=='large')))
                    sim('launch','--terminate-running-process',device,bundle,env=env)
                    deadline = time.monotonic()+22
                    while not ready.is_file() and time.monotonic()<deadline: time.sleep(.2)
                    dest = out / (stem+'.png')
                    sim('io',device,'screenshot','--type=png',str(dest))
                    if not ready.exists(): raise RuntimeError('No acknowledgement: '+stem)
                    name,w,h = ready.read_text().split(',')
                    if name!=page or min(int(w),int(h))<1 or (int(w)>int(h))!=(orientation=='landscape'):
                        raise RuntimeError('Check rotation in '+stem+' ('+w+' x '+h+')')
                    # Some Simulator runtimes save the rotated display in native portrait coordinates.
                    with dest.open("rb") as f: head = f.read(24)
                    if (int.from_bytes(head[16:20],"big") > int.from_bytes(head[20:24],"big")) != (int(w)>int(h)):
                        shutil.copyfile(alternate, dest)
                    if dest.stat().st_size < 4000: raise RuntimeError('Invalid capture: '+stem)
                    consecutive_startup_failures = 0
                    with (out/'screens.csv').open('a') as file:
                        file.write(','.join([stem,w,h,model,runtime])+'\n')
                except (subprocess.SubprocessError, ValueError, OSError, RuntimeError) as error:
                    failures.append(stem + " " + str(error))
                    print(failures[-1], flush=True)
                    (out/'failures.txt').write_text("\n".join(failures))
                    if not ready.exists(): consecutive_startup_failures += 1
                    if consecutive_startup_failures >= 4: raise RuntimeError("Repeated app startup failure")
        finally:
            for action in ['shutdown','delete']:
                try: sim(action,device)
                except subprocess.SubprocessError: print('Check temporary device',device)

    if '--build-and-test' in sys.argv:
        if failures: raise RuntimeError("One-tap navigation checks failed")
        return
    inspect = subprocess.run(['xcrun','swift',str(ROOT/'Review/Inspect.swift'),str(out)])
    if failures or inspect.returncode != 0:
        raise RuntimeError('Review capture failures and text checks under '+str(out))
    expected = len(matrix_for_device())*len(families())
    if len(list(out.glob("*.png"))) != expected: raise RuntimeError("Missing captures")

def main():
    out = ROOT/'Captures'/datetime.now().strftime('%Y-%m-%d-%H%M%S')
    out.mkdir(parents=True)
    (out/'screens.csv').write_text('screen,width,height,device,runtime\n')
    if "--captures-only" in sys.argv:
        simulate(Path(os.environ["RUNNER_TEMP"])/'AurynReview/Derived/Build/Products/Debug-iphonesimulator/Auryn.app',out)
        return
    from contextlib import nullcontext
    stage = "--build-and-test" in sys.argv
    temporary = nullcontext(Path(os.environ["RUNNER_TEMP"])/'AurynReview') if stage else tempfile.TemporaryDirectory(prefix="AurynReview-")
    with temporary as tmp:
        folder=Path(tmp)
        for name in ['Auryn','Auryn.xcodeproj']:
            shutil.copytree(ROOT/name,folder/name,ignore=shutil.ignore_patterns('xcuserdata'))
        build=['xcodebuild','-quiet','-IDEBuildingContinueBuildingAfterErrors=YES','-project','Auryn.xcodeproj','-scheme','Auryn','-configuration','Debug',
               '-destination','generic/platform=iOS Simulator','-derivedDataPath','Derived','CODE_SIGNING_ALLOWED=NO','ONLY_ACTIVE_ARCH=YES','ARCHS='+os.uname().machine,'build']
        print("Building the application. The first build needs internet for Swift packages.",flush=True)
        subprocess.run(build,cwd=folder,check=True)
        print("App compiled. Building the review copy.",flush=True)
        fixtures(folder)
        from install_tests import install
        install(folder)
        subprocess.run(build,cwd=folder,check=True)
        simulate(folder/'Derived/Build/Products/Debug-iphonesimulator/Auryn.app',out)
    if stage: return
    print('Open the PNG files to inspect content and layout:',out)
    if not os.environ.get("CI"): subprocess.run(['open',str(out)])

if __name__ == "__main__": main()
