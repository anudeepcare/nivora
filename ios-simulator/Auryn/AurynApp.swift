import SwiftUI

@main
struct AurynApp: App {
    @AppStorage("auryn.appearance") private var appearance = "system"
    private var scheme: ColorScheme? {
        switch appearance {
        case "light": return .light
        case "dark": return .dark
        default: return nil
        }
    }
    @StateObject private var store = Store()
    @Environment(\.scenePhase) private var phase
    @StateObject private var gate = AppGate()
    @State private var authPage = false

    var body: some Scene {
        WindowGroup {
            ZStack {
                if gate.locked {
                    VStack(spacing: 26) {
                        Brand(large: true)
                        Image(systemName: "lock.shield.fill").font(.system(size: 54)).foregroundStyle(Paint.violet)
                        Text("Workspace locked").font(.title2.bold())
                        if let message = gate.error { Caption(message) }
                        Button("Unlock AURYN") { Task { await gate.unlock() } }
                            .buttonStyle(SolidAction()).disabled(gate.prompting)
                    }.frame(maxWidth: 340).padding()
                } else if let data = store.snapshot {
                    MainTabs(data: data).id(store.generation)
                } else if store.starting {
                    RestoreView(connected: store.signedIn)
                } else if store.signedIn || authPage || store.entry != .login || store.issue != nil {
                    Welcome { authPage = false }
                } else {
                    FrontDoor { create in
                        authPage = true
                        store.navigateEntry(create ? .signup : .login)
                    }
                }
            }
            .environmentObject(store).environmentObject(gate)
            .preferredColorScheme(scheme)
            .tint(Paint.violet)
            .overlay {
                if phase != .active {
                    Rectangle().fill(.regularMaterial).ignoresSafeArea()
                }
            }
            .task(id: gate.locked) {
                if gate.locked {
                    if phase == .active { await gate.automatic() }
                } else { await store.restore() }
            }
            .onChange(of: store.snapshot == nil) { _, empty in if !empty { authPage = false } }
            .onOpenURL { url in Task { await store.receive(url) } }
            .onChange(of: phase) { _, next in
                gate.shield(next != .active)
                if next == .background { gate.background() }
                if next == .active {
                    Task {
                        if gate.locked { await gate.automatic() }
                        if !gate.locked && !store.starting { await store.resume() }
                    }
                }
            }
        }
    }
}

enum Desk: String, CaseIterable {
    case today = "Today", research = "Research", screener = "Screener"
    case watchlist = "Watchlist", portfolio = "Portfolio"
    var icon: String {
        switch self {
        case .today: return "house"
        case .research: return "chart.line.uptrend.xyaxis"
        case .screener: return "slider.horizontal.3"
        case .watchlist: return "bookmark"
        case .portfolio: return "chart.pie"
        }
    }
}


// Match the system launch image. Local sessions can proceed without flashing a loader.
private struct RestoreView: View {
    let connected: Bool
    @State private var waiting = false
    var body: some View {
        ZStack {
            Color("LaunchGround").ignoresSafeArea()
            Image("Mark").resizable().scaledToFit().frame(width: 64, height: 64)
                .accessibilityLabel("AURYN")
            if waiting {
                VStack(spacing: 12) {
                    ProgressView().controlSize(.small)
                    if connected { Caption("Restoring your workspace…") }
                }.offset(y: 85)
            }
        }.task {
            do {
                try await Task.sleep(for: .milliseconds(350))
                waiting = true
            } catch { return }
        }
    }
}
