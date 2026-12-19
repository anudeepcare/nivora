import SwiftUI
import LocalAuthentication

@MainActor final class AppGate: ObservableObject {
    @Published private(set) var enabled = UserDefaults.standard.bool(forKey: "auryn.lock")
    @Published private(set) var locked = UserDefaults.standard.bool(forKey: "auryn.lock")
    @Published private(set) var prompting = false
    @Published var error: String?
    private var pending = true
    private var current: LAContext?
    private var cover: UIView?
    func background() {
        current?.invalidate()
        current = nil
        prompting = false
        if enabled { pending = true; locked = true }
    }
    func shield(_ needed: Bool) {
        cover?.removeFromSuperview()
        cover = nil
        guard needed else { return }
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        guard let window = scenes.flatMap(\.windows).first(where: { $0.isKeyWindow }) else { return }
        let mask = UIView(frame: window.bounds)
        mask.autoresizingMask = [.flexibleHeight, .flexibleWidth]
        mask.backgroundColor = UIColor(named: "LaunchGround") ?? .systemBackground
        let logo = UIImageView(image: UIImage(named: "Mark"))
        logo.frame = CGRect(x: window.bounds.midX-32, y: window.bounds.midY-32, width: 64, height: 64)
        logo.autoresizingMask = [.flexibleLeftMargin, .flexibleRightMargin, .flexibleTopMargin, .flexibleBottomMargin]
        logo.contentMode = .scaleAspectFit
        mask.addSubview(logo)
        window.addSubview(mask)
        cover = mask
    }
    func automatic() async {
        guard pending, locked, !prompting else { return }
        pending = false
        await unlock()
    }
    func unlock() async {
        if await authenticate("Unlock your AURYN workspace") { locked = false }
    }
    func configure(_ value: Bool) async {
        guard await authenticate(value ? "Enable AURYN app lock" : "Turn off AURYN app lock") else { return }
        enabled = value
        UserDefaults.standard.set(value, forKey: "auryn.lock")
    }
    private func authenticate(_ reason: String) async -> Bool {
        guard !prompting else { return false }
        let context = LAContext()
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) else {
            error = "Set up a device passcode in Settings to use app lock."
            return false
        }
        prompting = true
        current = context
        error = nil
        let accepted = (try? await context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason)) == true
        guard context === current else { return false }
        current = nil
        prompting = false
        if !accepted { error = "Verification cancelled. Try again when ready." }
        return accepted
    }
}

struct LockSettings: View {
    @EnvironmentObject private var gate: AppGate
    var body: some View {
        Toggle(isOn: Binding(get: { gate.enabled }, set: { value in Task { await gate.configure(value) } })) {
            Label("App lock", systemImage: "lock.shield")
        }.disabled(gate.prompting)
        Caption(gate.error ?? "Require Face ID, Touch ID or the device passcode when returning to AURYN on this device.")
    }
}

struct MainTabs: View {
    @EnvironmentObject private var store: Store
    @Environment(\.scenePhase) private var phase
    @AppStorage("auryn.stream") private var streaming = false
    private var marketKey: String {
        guard phase == .active, data.marketEnabled else { return "" }
        return store.generation.uuidString + data.symbols.joined(separator:",")
    }
    let data: Snapshot
    @State private var tab: Desk = .today
    @State private var tools = false
    @State private var account = false
    @State private var search = false
    var body: some View {
        Group {
            if #available(iOS 18, *) { tabs.tabViewStyle(.sidebarAdaptable) }
            else { tabs }
        }
        .sensoryFeedback(.selection, trigger: tab)
        .task(id: marketKey) {
            if !marketKey.isEmpty { await store.fetchMarks(data.symbols) }
        }
        .task(id: marketKey + (streaming ? "+on" : "-off")) {
            if streaming && !marketKey.isEmpty { await store.followPrices(data.symbols) }
        }
        .fullScreenCover(isPresented: $tools) { ToolLibrary() }
        .sheet(isPresented: $account) { NavigationStack { AccountPage().toolbar { CloseButton() } } }
        .sheet(isPresented: $search) { Finder(data: data) }
    }
    private func icon(_ symbol: String) -> some View {
        Image(systemName: symbol).font(.system(size: 19, weight: .medium))
            .frame(width: 44, height: 44).contentShape(Rectangle())
    }
    private var tabs: some View {
        TabView(selection: $tab) {
            ForEach(Desk.allCases, id: \.self) { item in
                NavigationStack {
                    VStack(spacing: 0) {
                        HStack(spacing: 6) {
                            ViewThatFits(in: .horizontal) {
                                Brand().fixedSize()
                                Image("Mark").resizable().frame(width: 28, height: 28).accessibilityLabel("AURYN")
                            }
                            if data.demo { Kicker(title: "Demo", color: Paint.violet) }
                            Spacer(minLength: 0)
                            HStack(spacing: 1) {
                                Button { search = true } label: { icon("magnifyingglass") }
                                    .accessibilityLabel("Search").keyboardShortcut("k")
                                Button { tools = true } label: { icon("square.grid.2x2") }
                                    .accessibilityLabel("Tools").accessibilityIdentifier("auryn.tools")
                                Button { account = true } label: { icon("person.crop.circle.fill") }
                                    .foregroundStyle(Paint.violet).accessibilityLabel("Account")
                            }.buttonStyle(.plain).padding(.horizontal, 4).aurynGlass().layoutPriority(1)
                        }.frame(maxWidth: 900).padding(.horizontal, 18).padding(.vertical, 6)
                            .frame(maxWidth: .infinity).background(Paint.paper)
                        if let plan = data.access.preview {
                            Button { account = true } label: {
                                Label(plan.capitalized + " preview · Read only",systemImage:"eye.fill")
                                    .font(.footnote.bold()).frame(maxWidth:.infinity,minHeight:44)
                                    .background(Paint.violet.opacity(0.09))
                            }
                        }
                        DeskBody(data: data, tab: item).clipped()
                    }
                    .toolbar(.hidden, for: .navigationBar)
                    .toolbarBackground(Paint.paper, for: .tabBar)
                    .toolbarBackground(.visible, for: .tabBar)
                    .navigationDestination(for: Ticker.self) { ResearchDetail(data: data, symbol: $0.symbol, lens: $0.view ?? Lens.landing(data, $0.symbol)) }
                }.tabItem { Label(item.rawValue, systemImage: item.icon) }.tag(item)
            }
        }
    }
}

struct Finder: View {
    let data: Snapshot
    @State private var query = ""
    @State private var focus = true
    var body: some View {
        NavigationStack {
            ResearchPage(data: data, query: $query, focusSearch: $focus, finding:true)
                .navigationBarTitleDisplayMode(.inline).toolbar { CloseButton() }
                .navigationDestination(for: Ticker.self) { ResearchDetail(data: data, symbol: $0.symbol, lens: $0.view ?? Lens.landing(data, $0.symbol)) }
        }
    }
}

struct DeskBody: View {
    @EnvironmentObject private var store: Store
    let data: Snapshot
    let tab: Desk
    @State private var term = ""
    @State private var focus = false
    @State var mode: PositionMode = .market
    var body: some View {
        VStack(spacing: 0) {
            if let issue = store.issue {
                RetryLine(message: issue) { Task { await store.refresh() } }.padding(.horizontal)
            }
            switch tab {
            case .today: TodayPage(data: data)
            case .watchlist: WatchPage(data: data, query: $term)
            case .portfolio: Positions(data: data, query: $term, mode: $mode)
            case .research: ResearchPage(data: data, query: $term, focusSearch: $focus)
            case .screener: ScreenerPage(data: data)
            }
        }
    }
}
