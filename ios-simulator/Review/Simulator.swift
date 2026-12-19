// This is only compiled in a disposable simulator copy by REVIEW.command.
import SwiftUI
import UIKit

@main
struct ReviewApp: App {
    @StateObject private var store = Store()
    @StateObject private var gate = AppGate()
    private let env = ProcessInfo.processInfo.environment
    private var requested: String { env["AURYN_REVIEW"] ?? "Home" }

    private var page: String { requested.components(separatedBy: "-").first ?? requested }
    private var fixtureReport: Datum {
        let status = ["FeedPartial":"preview", "FeedRestricted":"restricted", "FeedMismatch":"subject-mismatch"][page] ?? "available"
        let record: [String:Any] = ["name":"Example Research","price":210.2,"provider":"EODHD"]
        let payload: [String:Any] = ["commercialDisplay":"license-review-required","entitlement":"unverified",
            "source":"SentiSense","status":status,"isPreview":status == "preview","asOf":"2026-10-16","data":["items":[record]]]
        return Datum(payload)
    }
    private var routes: [String:Module] {
        ["Permissions":Module("Feature access","/permissions"),"Inbox":Module("Support","/inbox"),
         "Validation":Module("Testing sessions","/validation"),"Comparison":.comparison, "Scenarios":.lab, "Monthly":.monthly, "Alerts":.alerts,
         "Audit":Module("Activity","/audit"), "Practice":Module("Paper trading","/trading"),
         "Plans":Module("Plans","/plans"), "Imports":.imports, "Performance":.performance]
    }
    var body: some Scene {
        WindowGroup {
            ZStack { screen }
                .environmentObject(store).environmentObject(gate)
                .preferredColorScheme(env["AURYN_DARK"] == "1" ? .dark : .light)
                .dynamicTypeSize(env["AURYN_LARGE"] == "1" ? .accessibility1 : .large)
                .tint(Paint.violet)
                .task {
                    if page.hasPrefix("Feed") {
                        let item = fixtureReport
                        precondition(!ResearchCopy.show("commercialDisplay", in:item))
                        precondition(!ResearchCopy.show("source", in:item))
                        precondition(!ResearchCopy.show("entitlement", in:item))
                        precondition(ResearchCopy.preview(item) == (page == "FeedPartial"))
                        precondition((ResearchCopy.unavailable(item) == nil) == ["FeedReady","FeedPartial"].contains(page))
                    }
                    if page == "Confirm" { store.testEntry(.verifySignup) }
                    else if page == "Recovery" { store.testEntry(.verifyReset) }
                    else if page == "Password" { store.testEntry(.newPassword) }
                    else if page == "Signup" { store.navigateEntry(.signup) }
                    else if page == "Reset" { store.navigateEntry(.reset) }
                    else if !["Home", "SignIn"].contains(page) { store.sample() }
                    if env["AURYN_TAPS"] != "1" { await ready() }
                }
        }
    }

    @ViewBuilder private var screen: some View {
        if page == "Home" { FrontDoor { _ in } }
        else if ["SignIn", "Signup", "Reset", "Confirm", "Recovery", "Password"].contains(page) { Welcome {} }
        else if let data = store.snapshot {
            if Desk(rawValue: page) != nil { MainTabs(data: data) }
            else if let lens = Lens(rawValue: page) {
                NavigationStack { ResearchDetail(data: data, symbol: "APP", lens: lens) }
            } else if page == "Account" {
                NavigationStack { AccountPage().toolbar { CloseButton() } }
            } else if page == "Members" {
                NativeDestination(module: Module("New members", "/owner"))
            } else if page == "Radar" {
                NativeDestination(module: .discovery)
            } else if page == "Allocation" {
                NativeDestination(module: Module("Allocation", "/portfolio", action: "Allocation"))
            } else if let route = routes[page] {
                NativeDestination(module:route)
            } else if page.hasPrefix("Guide"), let n = Int(page.dropFirst(5)), Module.guides.indices.contains(n) {
                NativeDestination(module:Module.guides[n])
            } else if page.hasPrefix("Market"), let n = Int(page.dropFirst(6)), Module.markets.indices.contains(n) {
                NativeDestination(module:Module.markets[n])
            } else if page == "Ledger" { LedgerPage() }
            else if page == "Transaction" { TestTransaction() }
            else if page == "Balances" { BalancePage(summary: PortfolioSummary(data.workspace.positions, store.quotes),showValue:true) }
            else if page == "Holding" { PositionEditor(item:nil,initialSymbol:"APP") }
            else if page == "Edit" { PositionEditor(item:data.workspace.positions.first) }
            else if page == "Finder" { Finder(data:data) }
            else if page == "Cost" { NavigationStack { DeskBody(data:data,tab:.portfolio,mode:.cost) } }
            else if page == "Returns" { NavigationStack { DeskBody(data:data,tab:.portfolio,mode:.returns) } }
            else if page == "Calendar" { NavigationStack { ContentPage { FeedPanel(symbols:data.symbols,events:true) } } }
            else if page == "ResearchViews" {
                ResearchMenu(list: Lens.allCases, selection: .constant(.pace))
            }
            else if page.hasPrefix("Feed") {
                NavigationStack {
                    ContentPage { ResourceSummary(path:"intelligence/APP",query:[:],value:fixtureReport) }
                        .navigationTitle("Company updates")
                }
            }
            else if page == "Preferences" { NavigationStack { WorkspacePreferencePage() } }
            else if page == "Tools" { ToolLibrary() }
            else { Text("Unknown test route") }
        }
    }

    @MainActor private func scrolls(_ view: UIView) -> [UIScrollView] {
        var list = [UIScrollView]()
        if let scroll = view as? UIScrollView, !scroll.isHidden, scroll.bounds.height > 90,
           scroll.contentSize.height > scroll.bounds.height + 32 { list.append(scroll) }
        for child in view.subviews { list.append(contentsOf: scrolls(child)) }
        return list
    }
    @MainActor private func ready() async {
        try? await Task.sleep(for: .milliseconds(450))
        let landscape = env["AURYN_WIDE"] == "1"
        guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first,
              let window = scene.windows.first(where: { $0.isKeyWindow }) else { return }
        if (window.bounds.width > window.bounds.height) != landscape {
            scene.requestGeometryUpdate(.iOS(interfaceOrientations: landscape ? .landscapeRight : .portrait))
        }
        for _ in 0..<25 {
            if (window.bounds.width > window.bounds.height) == landscape { break }
            try? await Task.sleep(for: .milliseconds(100))
        }
        try? await Task.sleep(for: .milliseconds(1600))
        guard !Task.isCancelled, window.bounds.width > 0, window.bounds.height > 0 else { return }
        if requested.hasSuffix("-Deep") || requested.hasSuffix("-End") {
            let screens = scrolls(window).sorted { $0.bounds.height > $1.bounds.height }
            guard let scroll = screens.first else { return }
            let last = scroll.contentSize.height - scroll.bounds.height + scroll.adjustedContentInset.bottom
            let target = requested.hasSuffix("-End") ? last : min(last,scroll.bounds.height * 0.88)
            scroll.setContentOffset(CGPoint(x:0,y:target),animated:false)
            try? await Task.sleep(for:.milliseconds(840))
        }
        let size = window.bounds.size
        let renderer = UIGraphicsImageRenderer(bounds: window.bounds)
        var drawn = false
        let capture = renderer.pngData { _ in
            drawn = window.drawHierarchy(in: window.bounds, afterScreenUpdates: true)
        }
        if drawn {
            try? capture.write(to: URL.documentsDirectory.appending(path: "review-window.png"), options: .atomic)
        }
        let msg = "\(requested),\(Int(size.width)),\(Int(size.height))"
        try? msg.write(to: URL.documentsDirectory.appending(path: "review-ready.txt"), atomically: true, encoding: .utf8)
    }
}

