import SwiftUI
import UIKit

@main
struct AurynApp: App {
    init() {
        let item = UITabBarItem.appearance()
        item.setTitleTextAttributes([.font: UIFont.systemFont(ofSize: 11, weight: .medium)], for: .normal)
        item.setTitleTextAttributes([.font: UIFont.systemFont(ofSize: 11, weight: .semibold)], for: .selected)
    }
    @AppStorage("auryn.appearance") private var appearance = "system"
    private var scheme: ColorScheme? {
        switch appearance {
        case "light": return .light
        case "dark": return .dark
        default: return nil
        }
    }
    @UIApplicationDelegateAdaptor(AlertDelegate.self) private var alerts
    @StateObject private var store = Store()
    @Environment(\.scenePhase) private var phase
    @StateObject private var gate = AppGate()
    @State private var authPage = false

    // Never read Keychain synchronously from the rendering path. DeviceAlerts
    // still verifies ownership against the actual session when the task runs.
    private var notificationSession: UUID? {
        guard !gate.locked, !store.starting, store.signedIn,
              let data = store.snapshot, !data.demo, data.access.preview == nil else { return nil }
        return store.generation
    }

    var body: some Scene {
        WindowGroup {
            ZStack {
                if gate.locked {
                    LockedWelcome()
                } else if Configuration.identity.isStaging && !store.starting && !store.configured {
                    VStack(spacing: 18) {
                        Image(systemName: "network.slash").font(.largeTitle)
                        Text("Sign-in unavailable").font(.title2.bold())
                        if Configuration.ready && Configuration.identity.needsStagingProbe {
                            Text(store.verificationIssue)
                            Button("Try again") { Task { await store.retryStaging() } }
                                .buttonStyle(.borderedProminent)
                        } else {
                            Text("This build is missing a valid connection. Check the project settings and rebuild.")
                        }
                    }
                    .multilineTextAlignment(.center).padding(28)
                } else if let data = store.snapshot, data.demo {
                    SampleWorkspace(data: data).id(store.generation)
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
                if store.starting && !gate.locked {
                    gate.prepareLaunch(hasSession: store.hasPrivateSession)
                    if gate.locked { return }
                }
                if gate.locked {
                    if phase == .active { await gate.automatic() }
                } else { await store.restore() }
            }
            .task(id: notificationSession) {
                guard notificationSession != nil, !Task.isCancelled else { return }
                await DeviceAlerts.shared.resume(store)
            }
            .onChange(of: store.entry) { _, destination in
                if destination != .login { authPage = true }
            }
            .onChange(of: store.snapshot == nil) { _, empty in if !empty { authPage = false } }
            .onChange(of: store.signedIn) { _, connected in
                if !connected { authPage = false }
                if connected && phase == .background { gate.requireUnlock() }
            }
            .onOpenURL { url in Task { await store.receive(url) } }
            .onChange(of: phase) { _, next in
                gate.shield(next != .active)
                if next == .background { gate.background(hasSession: store.hasPrivateSession) }
                if next == .active {
                    gate.updateMethod()
                    Task {
                        if gate.locked { await gate.automatic() }
                        if !gate.locked && !store.starting {
                            await store.resume()
                            if !gate.locked { await DeviceAlerts.shared.resume(store) }
                        }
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
        case .research: return "chart.bar"
        case .screener: return "line.3.horizontal.decrease"
        case .watchlist: return "bookmark"
        case .portfolio: return "briefcase"
        }
    }
}


// Match the system launch image. Local sessions can proceed without flashing a loader.
private struct RestoreView: View {
    let connected: Bool
    @Environment(\.accessibilityReduceMotion) private var reduced
    @State private var waiting = false

    var body: some View {
        ZStack {
            Color("LaunchGround").ignoresSafeArea()
            VStack(spacing: 16) {
                Image("Mark").resizable().scaledToFit().frame(width: 64, height: 64)
                    .accessibilityLabel("AURYN")
                Text(connected ? "Opening your workspace" : "Opening AURYN")
                    .font(.subheadline).foregroundStyle(Paint.muted)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .opacity(waiting ? 1 : 0).accessibilityHidden(!waiting)
            }.padding(.horizontal, 20)
        }.task {
            do { try await Task.sleep(for: .milliseconds(420)) } catch { return }
            if !Task.isCancelled {
                withAnimation(reduced ? nil : .easeOut(duration: 0.15)) { waiting = true }
            }
        }
    }
}
