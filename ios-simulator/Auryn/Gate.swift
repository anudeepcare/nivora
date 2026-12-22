import SwiftUI
import LocalAuthentication

@MainActor final class AppGate: ObservableObject {
    @Published private(set) var enabled = UserDefaults.standard.bool(forKey: "auryn.lock")
    @Published private(set) var locked = false
    @Published private(set) var prompting = false
    @Published var error: String?
    private var pending = false
    private var checkedInitialSession = false
    @Published private(set) var method = DeviceMethod.passcode
    enum DeviceMethod: String {
        case face = "Face ID", touch = "Touch ID", passcode = "device passcode"
        var icon: String {
            switch self {
            case .face: return "faceid"
            case .touch: return "touchid"
            case .passcode: return "lock.shield"
            }
        }
    }

    init() { updateMethod() }

    func updateMethod() {
        let context = LAContext()
        let supported = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
        let value: DeviceMethod
        switch context.biometryType {
        case .faceID where supported: value = .face
        case .touchID where supported: value = .touch
        default: value = .passcode
        }
        if value != method { method = value }
    }

    func prepareLaunch(hasSession: Bool) {
        guard !checkedInitialSession else { return }
        checkedInitialSession = true
        if enabled && hasSession { requireUnlock() }
    }

    func requireUnlock() {
        guard enabled else { return }
        error = nil
        pending = true
        locked = true
    }

    func signedOut() {
        pending = false
        locked = false
        error = nil
    }
    private var current: LAContext?
    private var cover: UIView?
    func background(hasSession: Bool) {
        current?.invalidate()
        current = nil
        prompting = false
        if hasSession { requireUnlock() }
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
        guard locked, !prompting else { return }
        pending = false
        if await authenticate("Unlock your AURYN workspace") { locked = false }
    }
    func configure(_ value: Bool) async {
        guard !locked, enabled != value else { return }
        guard await authenticate(value ? "Enable AURYN app lock" : "Turn off AURYN app lock") else { return }
        updateMethod()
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
        do {
            let accepted = try await context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason)
            guard context === current else { return false }
            current = nil
            prompting = false
            if !accepted { error = "Verification failed. Try again." }
            return accepted
        } catch {
            guard context === current else { return false }
            current = nil
            prompting = false
            switch (error as? LAError)?.code {
            case .userCancel, .systemCancel, .appCancel: self.error = locked ? "Still locked. Tap Unlock to try again." : "Verification canceled. Your setting hasn’t changed."
            case .passcodeNotSet: self.error = "Set up a passcode in Settings, then try again."
            default: self.error = "Couldn’t verify your identity. Try again with your device passcode."
            }
            return false
        }
    }
}

struct LockSettings: View {
    @EnvironmentObject private var gate: AppGate
    var compact = false
    var canEnable = true
    var body: some View {
        Toggle(isOn: Binding(get: { gate.enabled }, set: { value in Task { await gate.configure(value) } })) {
            Label("Unlock with " + gate.method.rawValue, systemImage: gate.method.icon)
                .font(.subheadline).fixedSize(horizontal: false, vertical: true)
        }
        .tint(Paint.violet).frame(minHeight: 44)
        .disabled(gate.prompting || (!gate.enabled && !canEnable))
        .accessibilityIdentifier(compact ? "entry.protect" : "account.protect")
        .accessibilityHint("Verify your identity on this device when returning to a signed-in workspace.")
        if let explanation = gate.error {
            Caption(explanation)
        } else if !compact || gate.enabled {
            Caption(gate.method == .passcode
                ? "Require this device’s passcode when you return to a signed-in workspace."
                : "Use " + gate.method.rawValue + " or your device passcode when you return to a signed-in workspace.")
        }
    }
}

struct LockedWelcome: View {
    @EnvironmentObject private var gate: AppGate
    @EnvironmentObject private var store: Store
    @State private var confirm = false
    var body: some View {
        GeometryReader { box in
            ScrollView {
                VStack(spacing: 16) {
                    Brand().padding(.bottom, 18)
                    Text("Welcome back").font(.system(.largeTitle, design: .rounded, weight: .medium))
                        .fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
                    if let error = gate.error {
                        Label(error, systemImage: "exclamationmark.circle")
                            .font(.subheadline).foregroundStyle(Paint.loss).fixedSize(horizontal: false, vertical: true)
                    }
                    Button {
                        Task { await gate.unlock() }
                    } label: {
                        Label("Unlock with " + gate.method.rawValue, systemImage: gate.method.icon)
                            .fixedSize(horizontal: false, vertical: true)
                    }.buttonStyle(ArrivalAction()).accessibilityIdentifier("lock.open").padding(.top, 12)
                    Button("Sign out") { confirm = true }.font(.subheadline).frame(minHeight: 44)
                }.multilineTextAlignment(.center).disabled(gate.prompting || store.busy)
                    .frame(maxWidth: 384).padding(22).frame(maxWidth: .infinity, minHeight: box.size.height)
            }
        }
        .background { ArrivalBackground() }
        .confirmationDialog("Sign out on this device?", isPresented: $confirm, titleVisibility: .visible) {
            Button("Sign out", role: .destructive) {
                Task {
                    await store.leave()
                    if !store.hasPrivateSession { gate.signedOut() }
                    else { gate.error = "Unable to sign out. Please try again." }
                }
            }
            Button("Cancel", role: .cancel) {}
        }
    }
}

// Keep quote and logo subscriptions out of the tab and navigation builders.
// A price tick should not reconstruct every desk's masthead and destinations.
private struct MarketSubscriptions: ViewModifier {
    @EnvironmentObject private var store: Store
    @Environment(\.scenePhase) private var phase
    @AppStorage("auryn.stream") private var streaming = true
    let data: Snapshot

    private struct Request: Equatable {
        let generation: UUID
        let symbols: [String]
    }

    func body(content: Content) -> some View {
        let symbols = phase == .active && data.marketEnabled ? data.symbols : []
        let key = Request(generation: store.generation, symbols: symbols)
        let live = streaming && phase == .active && data.marketEnabled ? store.streamList(symbols) : []
        let liveKey = Request(generation: store.generation, symbols: live)
        return content
            .task(id: key) {
                guard !symbols.isEmpty, !Task.isCancelled else { return }
                await store.fetchMarks(symbols)
            }
            .task(id: key) {
                guard !symbols.isEmpty, !Task.isCancelled else { return }
                await store.keepPricesCurrent(symbols)
            }
            .task(id: liveKey) {
                guard !live.isEmpty, !Task.isCancelled else { return }
                await store.followPrices(live)
            }
    }
}

// The first example has its own navigation root. Closing it goes straight
// home. Opening all tabs reuses the same in-memory data and research cache.
struct SampleWorkspace: View {
    let data: Snapshot
    @EnvironmentObject private var store: Store
    @Environment(\.dynamicTypeSize) private var type

    var body: some View {
        if data.demo, let symbol = store.exampleSymbol {
            NavigationStack {
                ResearchDetail(data: data, symbol: symbol, lens: store.exampleLens)
                    .toolbar {
                        ToolbarItem(placement: .topBarLeading) {
                            Button { store.closeDemo() } label: {
                                Image(systemName: "xmark").frame(width: 44, height: 44)
                            }
                            .accessibilityLabel("Close demo and return home")
                            .accessibilityIdentifier("demo.close")
                        }
                        ToolbarItem(placement: .topBarTrailing) {
                            Button { store.showDemoWorkspace() } label: {
                                if type > .xLarge {
                                    Image(systemName: "square.grid.2x2").frame(width: 44, height: 44)
                                } else {
                                    Text("Full demo").font(.subheadline).frame(minHeight: 44)
                                }
                            }
                            .accessibilityLabel("Open full demo")
                            .accessibilityIdentifier("demo.workspace")
                        }
                    }
                    .navigationDestination(for: Ticker.self) { item in
                        ResearchDetail(data: data, symbol: item.symbol, lens: item.view ?? .pace)
                    }
            }
        } else {
            MainTabs(data: data)
        }
    }
}

private struct DemoExitButton: View {
    @EnvironmentObject private var store: Store

    var body: some View {
        Button { store.closeDemo() } label: {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) {
                    Image("Mark").resizable().scaledToFit().frame(width: 24, height: 24)
                    Text("Exit demo").font(.subheadline)
                }.fixedSize()
                Text("Exit demo").font(.footnote).fixedSize()
                Image(systemName: "xmark").frame(width: 44, height: 44)
            }.frame(minHeight: 44).contentShape(Rectangle())
        }.accessibilityLabel("Exit demo").accessibilityIdentifier("demo.exit")
    }
}

// Keep registration progress from rebuilding all five navigation stacks.
private struct AlertPresentation: ViewModifier {
    let allowed: Bool
    @ObservedObject private var deviceAlerts = DeviceAlerts.shared

    func body(content: Content) -> some View {
        content.sheet(isPresented: Binding(get: {
            deviceAlerts.openInbox && allowed
        }, set: { if !$0 { deviceAlerts.openInbox = false } })) {
            NativeDestination(module: .alerts)
        }
    }
}

private struct DeskMenuKey: EnvironmentKey {
    static var defaultValue: AnyView? { nil }
}
extension EnvironmentValues {
    var deskMenu: AnyView? {
        get { self[DeskMenuKey.self] }
        set { self[DeskMenuKey.self] = newValue }
    }
}

struct DeskHeading: View {
    let title: String
    var subtitle: String? = nil
    @Environment(\.deskMenu) private var menu
    @Environment(\.dynamicTypeSize) private var type

    var body: some View {
        let layout = type > .large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6))
                                   : AnyLayout(HStackLayout(spacing: 4))
        return layout {
            HStack(spacing: 7) {
                if menu != nil {
                    Image("Mark").resizable().scaledToFit().frame(width: 23, height: 23)
                        .accessibilityLabel("AURYN")
                }
                VStack(alignment: .leading, spacing: 0) {
                    Text(title).font(.title2.bold()).tracking(-0.6).foregroundStyle(Paint.ink)
                        .lineLimit(type.isAccessibilitySize ? nil : 1).minimumScaleFactor(0.67)
                        .accessibilityAddTraits(.isHeader)
                    if let subtitle { Text(subtitle).font(.caption).foregroundStyle(Paint.muted) }
                }
            }.frame(maxWidth: .infinity, alignment: .leading)
            HStack(spacing: 0) {
                if let menu { menu }
            }
            .labelStyle(.iconOnly).buttonStyle(.plain).foregroundStyle(Paint.ink)
            .font(.body.weight(.medium)).fixedSize().aurynGlass(cornerRadius: 23)
        }.padding(.vertical, 4)
    }
}

struct MainTabs: View {
    let data: Snapshot
    @State private var tab: Desk = .today
    @State private var tools = false
    @State private var account = false
    @AppStorage("auryn.appearance") private var appearance = "system"
    @Environment(\.colorScheme) private var scheme
    var body: some View {
        Group {
            if #available(iOS 18, *) { tabs.tabViewStyle(.sidebarAdaptable) }
            else { tabs }
        }
        .sensoryFeedback(.selection, trigger: tab)
        .modifier(MarketSubscriptions(data: data))
        // The signed-in workspace is mounted only after the app lock clears.
        .modifier(AlertPresentation(allowed: !tools && !account && !data.demo && data.access.preview == nil))
        .fullScreenCover(isPresented: $tools) { ToolLibrary() }
        .sheet(isPresented: $account) { NavigationStack { AccountPage().toolbar { CloseButton() } } }

    }
    private func icon(_ symbol: String) -> some View {
        Image(systemName: symbol).font(.system(size: 18, weight: .regular))
            .frame(width: 44, height: 44).contentShape(Rectangle())
    }

    private var accountIcon: some View {
        ZStack {
            Circle().fill(Paint.violet.opacity(0.12)).frame(width: 32, height: 32)
            if let email = data.workspace.email, let first = email.first, !data.demo {
                Text(String(first).uppercased()).font(.subheadline.weight(.medium))
                    .dynamicTypeSize(...DynamicTypeSize.xLarge).lineLimit(1).minimumScaleFactor(0.75)
            } else {
                Image(systemName: "person").font(.subheadline)
            }
        }
        .foregroundStyle(Paint.violet)
        .frame(width: 44, height: 44).contentShape(Rectangle())
    }

    private var controls: some View {
        HStack(spacing: 0) {
            NavigationLink(value: WorkspaceRoute.search) { icon("magnifyingglass") }
                .accessibilityLabel("Search").keyboardShortcut("k")
                .accessibilityIdentifier("auryn.search")
            Button { tools = true } label: { icon("square.grid.2x2") }
                .accessibilityLabel("Tools").accessibilityIdentifier("auryn.tools")
            Button { appearance = scheme == .light ? "dark" : "light" } label: {
                icon(scheme == .light ? "moon.stars" : "sun.max")
            }.accessibilityLabel(scheme == .light ? "Dark mode" : "Light mode")
            Button { account = true } label: { accountIcon }
                .accessibilityLabel("Account")
        }
    }

    private var masthead: some View {
        VStack(spacing: 0) {
            if data.demo { DemoExitButton() }
            if let plan = data.access.preview {
                Button { account = true } label: {
                    Label(plan.capitalized + " preview · Read only",systemImage:"eye.fill")
                        .font(.footnote.weight(.medium)).frame(maxWidth:.infinity,minHeight:44)
                        .background(Paint.violet.opacity(0.09))
                }
            }
        }
    }

    private var tabs: some View {
        TabView(selection: $tab) {
            ForEach(Desk.allCases, id: \.self) { item in
                NavigationStack {
                    VStack(spacing: 0) {
                        masthead
                        DeskBody(data: data, tab: item)
                            .environment(\.deskMenu, AnyView(controls))
                    }
                    .toolbar(.hidden, for: .navigationBar)
                    .toolbarBackground(.automatic, for: .tabBar)
                    .navigationDestination(for: WorkspaceRoute.self) { _ in
                        WorkspaceSearch(data: data)
                    }
                    .navigationDestination(for: Ticker.self) { ResearchDetail(data: data, symbol: $0.symbol, lens: $0.view ?? Lens.landing(data, $0.symbol)) }
                }.tabItem { Label(item.rawValue, systemImage: item.icon) }.tag(item)
            }
        }
    }
}

private enum WorkspaceRoute: Hashable { case search }

struct WorkspaceSearch: View {
    let data: Snapshot
    @State private var query = ""
    @State private var focus = true
    init(data: Snapshot, initial: String = "") {
        self.data = data
        _query = State(initialValue: initial)
        _focus = State(initialValue: initial.isEmpty)
    }
    var body: some View {
        ResearchPage(data: data, query: $query, focusSearch: $focus, finding: true)
            .navigationTitle("Search").navigationBarTitleDisplayMode(.inline)
            .toolbar(.visible, for: .navigationBar)
    }
}

struct Finder: View {
    let data: Snapshot
    var body: some View {
        NavigationStack {
            WorkspaceSearch(data: data).toolbar { CloseButton() }
                .navigationDestination(for: Ticker.self) { ResearchDetail(data: data, symbol: $0.symbol, lens: $0.view ?? Lens.landing(data, $0.symbol)) }
        }
    }
}

private struct WorkspaceIssue: View {
    @EnvironmentObject private var store: Store
    var body: some View {
        if let issue = store.issue, store.snapshot?.demo != true {
            RetryLine(message: issue) { Task { await store.refresh() } }
                .disabled(store.busy || store.writing)
                .padding(.horizontal, 12)
                .background(Paint.amber.opacity(0.08), in: RoundedRectangle(cornerRadius: 12))
                .frame(maxWidth: 900)
                .padding(.horizontal, 16).padding(.vertical, 4)
        }
    }
}

struct DeskBody: View {
    let data: Snapshot
    let tab: Desk
    @State private var term = ""
    @State private var focus = false
    @State var mode: PositionMode = .market
    var body: some View {
        VStack(spacing: 0) {
            WorkspaceIssue()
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
