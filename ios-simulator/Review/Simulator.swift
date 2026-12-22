// This is only compiled in a disposable simulator copy by REVIEW.command.
import SwiftUI
import UIKit

@main
struct ReviewApp: App {
    private let env = ProcessInfo.processInfo.environment
    @State private var index = 0
    private var items: [String] {
        (env["AURYN_MATRIX"] ?? ("light:" + (env["AURYN_REVIEW"] ?? "Home"))).components(separatedBy: "|")
    }

    var body: some Scene {
        WindowGroup {
            if index < items.count {
                ReviewScreen(item: items[index]) { index += 1 }.id(index)
            } else {
                Text("Capture complete").accessibilityIdentifier("review.finished")
            }
        }
    }
}

// Recreate the store, gate, navigation state and view for every page. The
// simulator stays in the orientation requested by XCUIDevice for the batch.
private struct ReviewScreen: View {
    let item: String
    let finish: () -> Void
    private var requested: String { item.components(separatedBy: ":").last! }
    private var style: String { item.components(separatedBy: ":").first! }
    @StateObject private var store = Store()
    @StateObject private var gate = AppGate()
    @State private var showingEntry = false
    private let env = ProcessInfo.processInfo.environment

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
         "Validation":Module("Testing sessions","/validation"),"Comparison":.comparison, "Strategy":.strategy, "Scenarios":.lab, "Monthly":.monthly, "Alerts":.alerts,
         "Audit":Module("Activity","/audit"), "Practice":Module("Paper trading","/trading"),
         "Plans":Module("Plans","/plans"), "Imports":.imports, "Performance":.performance]
    }
    var body: some View {
            ZStack { screen }
                .environmentObject(store).environmentObject(gate)
                .environment(\.openURL, OpenURLAction { _ in .discarded })
                .preferredColorScheme(style == "dark" ? .dark : .light)
                .dynamicTypeSize(style == "large" ? .accessibility1 : .large)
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
                    if env["AURYN_MATRIX"] != nil {
                        await ready()
                        if !Task.isCancelled { finish() }
                    }
                }
    }

    // The original public route was a static capture. Drive the same callbacks
    // as the app, with the disposable store's auth client disabled.
    @ViewBuilder private var publicFlow: some View {
        if let data = store.snapshot {
            SampleWorkspace(data: data)
        } else if showingEntry || store.entry != .login {
            Welcome { showingEntry = false }
        } else {
            FrontDoor { create in
                showingEntry = true
                store.navigateEntry(create ? .signup : .login)
            }
        }
    }

    // Isolate each report below the fold, so every size shows the actual rows.
    @ViewBuilder private var researchState: some View {
        let fixtures = Datum.examples["ReviewFixtures"]
        if page.hasPrefix("Indicator") {
            let family = String(page.dropFirst("Indicator".count))
            let study = CompanyStudy(source: Datum.examples["APP"], model: fixtures["Signals"])
            IndicatorDesk.review(study, family: family)
        } else if page == "PaceVisits" {
            SectionTitle("After entering a zone")
            PaceOutcomes.review(fixtures[page])
        } else if page == "Segments" {
            SectionTitle("Segments")
            ResourceSummary(path: "research-context/APP", query: ["kind":"segments"], value: fixtures[page])
        } else if page == "InsiderFilings" {
            SectionTitle("Insider filings")
            ResourceSummary(path: "intelligence/APP", query: ["dataset":"insiders"], value: fixtures[page])
        } else if page == "Politicians" {
            SectionTitle("Politicians")
            ResourceSummary(path: "intelligence/APP", query: ["dataset":"politicians"], value: fixtures[page])
        } else {
            SectionTitle("Company details")
            ResourceSummary(path: "enrichment/APP", query: [:], value: fixtures[page])
        }
    }

    @ViewBuilder private var screen: some View {
        if page == "Home" { publicFlow }
        else if ["SignIn", "Signup", "Reset", "Confirm", "Recovery", "Password"].contains(page) { Welcome {} }
        else if let data = store.snapshot {
            if let tab = Desk(rawValue: page) { MainTabs(data: data, reviewTab: tab) }
            else if let lens = Lens(rawValue: page) {
                NavigationStack { ResearchDetail(data: data, symbol: "APP", lens: lens) }
            } else if ["IndicatorTrend","IndicatorRisk","IndicatorFlow","PaceVisits","Segments","Politicians","InsiderFilings","EmptyCompany","NestedCompany"].contains(page) {
                NavigationStack {
                    ContentPage { researchState }.navigationTitle("APP").navigationBarTitleDisplayMode(.inline)
                }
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
           scroll.contentSize.height > 0, scroll.bounds.width > 160 { list.append(scroll) }
        for child in view.subviews { list.append(contentsOf: scrolls(child)) }
        return list
    }
    @MainActor private func ready() async {
        let landscape = env["AURYN_WIDE"] == "1"
        try? await Task.sleep(for: .milliseconds(950))
        guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first,
              let window = scene.windows.first(where: { $0.isKeyWindow }) ?? scene.windows.first else { return }
        // XCUIDevice rotates the actual display. Never simulate a rotation by
        // resizing or transforming the view or the image.
        for _ in 0..<40 {
            if (window.bounds.width > window.bounds.height) == landscape { break }
            try? await Task.sleep(for: .milliseconds(100))
        }
        if ["Finder", "SignIn", "Signup", "Reset", "Password", "Recovery", "Confirm"].contains(page), window.endEditing(true) { try? await Task.sleep(for: .milliseconds(360)) }
        guard !Task.isCancelled, window.bounds.width > 0, window.bounds.height > 0 else { return }
        if requested.hasSuffix("-Deep") || requested.hasSuffix("-End") {
            let screens = scrolls(window).sorted { $0.bounds.height > $1.bounds.height }
            guard let scroll = screens.first else { return }
            let last = max(0, scroll.contentSize.height - scroll.bounds.height + scroll.adjustedContentInset.bottom)
            if last == 0 { print("Full content fits without scrolling:", requested) }
            let target = requested.hasSuffix("-End") ? last : min(last,scroll.bounds.height * 0.88)
            scroll.setContentOffset(CGPoint(x:0,y:target),animated:false)
            try? await Task.sleep(for:.milliseconds(540))
        }
        let size = window.bounds.size
        let renderer = UIGraphicsImageRenderer(bounds: window.bounds)
        let capture = renderer.pngData { context in
            if !window.drawHierarchy(in: window.bounds, afterScreenUpdates: true) {
                window.layer.render(in: context.cgContext)
            }
        }
        let stem = (landscape ? "landscape-" : "portrait-") + style + "-" + requested
        let file = URL.documentsDirectory.appending(path: stem)
        do {
            try capture.write(to: file.appendingPathExtension("png"), options: .atomic)
            let msg = "\(requested),\(Int(size.width)),\(Int(size.height))"
            try msg.write(to: file.appendingPathExtension("txt"), atomically: true, encoding: .utf8)
        } catch { print("Capture failed", stem, error) }
    }
}
