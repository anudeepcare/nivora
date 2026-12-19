import SwiftUI

struct Feed: Decodable {
    struct Article: Decodable, Identifiable {
        let symbol, date, title, url: String
        var id: String { url }
    }
    struct Event: Decodable {
        let symbol, date, kind, detail: String
    }
    let followed, newsFollowed: Int
    let eventsReady, newsReady: Bool?
    let news: [Article]
    let events: [Event]
    let issues: [String]
    let retrievedAt: String
}

struct FeedPanel: View {
    @EnvironmentObject private var store: Store
    let symbols: [String]
    var events = false
    @State private var articles: [Feed.Article] = []
    @State private var schedule: [Feed.Event] = []
    @State private var incomplete = false
    @State private var loading = false
    @State private var refreshID = 0
    @State private var shown = 8
    @State private var loadedFeed = ""
    @State private var checked = 0
    @State private var filter = ""
    private var identity: String { symbols.joined(separator: ",") + (events ? "events" : "news") + String(refreshID) }
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if symbols.isEmpty {
                Caption("Save a stock to see company updates. Crypto pairs are excluded from this feed.")
            } else {
                HStack(spacing: 8) {
                    if symbols.count > 1 {
                        Menu {
                            Picker("Company", selection: $filter) {
                                Text("All companies").tag("")
                                ForEach(symbols.sorted(), id: \.self) { Text($0).tag($0) }
                            }
                        } label: {
                            HStack(spacing: 5) {
                                Text(filter.isEmpty ? "All companies" : filter)
                                Image(systemName: "chevron.down").font(.caption2.bold())
                            }.font(.subheadline.weight(.semibold)).frame(minHeight: 44)
                        }.onChange(of: filter) { _,_ in shown = 8 }
                    } else { Text(events ? "Upcoming events" : "In the news").font(.headline) }
                    Spacer(minLength: 0)
                    if loading { ProgressView().controlSize(.small) }
                    if symbols.count > 1 { Caption("\(checked)/\(symbols.count) checked") }
                    Button { refreshID += 1 } label: {
                        Image(systemName: "arrow.clockwise").frame(width: 44, height: 44)
                    }.accessibilityLabel("Refresh company updates").disabled(loading)
                }
                let news = articles.filter { filter.isEmpty || $0.symbol == filter }
                let dates = schedule.filter { filter.isEmpty || $0.symbol == filter }
                if incomplete { Caption("Some updates couldn’t be checked. Earlier results may still appear.") }
                if events {
                    if dates.isEmpty && !loading && !incomplete && checked > 0 { Caption("No upcoming events returned.") }
                    ForEach(dates.prefix(shown).indices, id: \.self) { i in
                        let event = dates[i]
                        TickerButton(symbol: event.symbol) {
                            HStack(spacing: 12) {
                                CompanyMark(symbol: event.symbol)
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(event.symbol + " · " + event.kind.capitalized).font(.subheadline.bold())
                                    Caption(event.detail)
                                }
                                Spacer()
                                Text(stampText(event.date)).font(.caption.weight(.medium)).foregroundStyle(Paint.green)
                            }
                        }
                        Divider()
                    }
                } else {
                    if news.isEmpty && !loading && !incomplete && checked > 0 { Caption("No recent headlines returned.") }
                    ForEach(news.prefix(shown)) { article in
                        if let url = URL(string: article.url), url.scheme == "https", url.host != nil {
                            StoryRow(symbol: article.symbol, date: article.date, headline: article.title, url: url)
                            Divider()
                        }
                    }
                }
                if shown < (events ? dates.count : news.count) {
                    Button { shown += 12 } label: {
                        Label("More updates", systemImage: "chevron.down").font(.subheadline.bold())
                            .frame(maxWidth: .infinity, minHeight: 44).background(Paint.violet.opacity(0.07), in: RoundedRectangle(cornerRadius: 13))
                    }
                }
            }
        }.task(id: identity) { await read() }
    }

    @State private var lastRequest = ""
    private func read() async {
        let key = symbols.joined(separator: ",") + (events ? "/events" : "/news")
        if let value = store.feedCache[key], (refreshID == 0 || lastRequest == identity),
           (0..<120).contains(Date().timeIntervalSince(value.created)) {
            articles = value.news
            schedule = value.events
            checked = value.checked
            incomplete = false
            loadedFeed = key
            loading = false
            if !symbols.contains(filter) { filter = "" }
            return
        }
        let requested = identity
        let epoch = store.generation
        checked = 0
        loading = true
        incomplete = false
        shown = 8
        let feedKey = symbols.joined(separator: ",") + (events ? "/events" : "/news")
        if feedKey != loadedFeed {
            articles = []
            schedule = []
            loadedFeed = feedKey
        }
        var nextNews: [Feed.Article] = []
        var nextEvents: [Feed.Event] = []
        var seen = Set<String>()
        var headlines = Set<String>()
        if !symbols.contains(filter) { filter = "" }
        for start in stride(from: 0, to: symbols.count, by: 30) {
            let group = symbols.dropFirst(start).prefix(30)
            do {
                let feed: Feed = try await store.request("home-feed", ["symbols": group.joined(separator: ","), "kind": events ? "events" : "news"])
                try Task.checkCancellation()
                let ready = (events ? feed.eventsReady : feed.newsReady) ?? feed.issues.isEmpty
                if !feed.issues.isEmpty || !ready { incomplete = true }
                for item in feed.news {
                    let key = item.title.lowercased().split(whereSeparator: { !$0.isLetter && !$0.isNumber }).joined(separator: " ")
                    guard !key.isEmpty, seen.insert(item.url).inserted, headlines.insert(item.symbol + "|" + key).inserted else { continue }
                    nextNews.append(item)
                }
                nextEvents.append(contentsOf: feed.events)
                if start + group.count == symbols.count || (articles.isEmpty && schedule.isEmpty) {
                    articles = nextNews.sorted { $0.date > $1.date }
                    schedule = nextEvents.sorted { $0.date < $1.date }
                }
                checked += events ? (ready ? feed.followed : 0) : feed.newsFollowed
            } catch {
                if Task.isCancelled { return }
                incomplete = true
                break
            }
        }
        guard !Task.isCancelled, store.generation == epoch, requested == identity else { return }
        loading = false
        lastRequest = requested
        if !incomplete {
            if store.feedCache.count >= 12, let oldest = store.feedCache.min(by: { $0.value.created < $1.value.created }) {
                store.feedCache.removeValue(forKey: oldest.key)
            }
            store.feedCache[key] = FeedSnapshot(news: articles, events: schedule, checked: checked)
        }
    }
}

struct FeedSnapshot {
    let news: [Feed.Article]
    let events: [Feed.Event]
    let checked: Int
    let created = Date()
}

private struct NewsHeadline: View {
    let symbol, date, publisher, headline: String
    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack(spacing: 7) {
                CompanyMark(symbol: symbol, size: 24)
                Text(symbol).font(.caption.bold()).foregroundStyle(Paint.violet)
                if !ResearchCopy.containsService(publisher) { Text(publisher).lineLimit(1) }
                Spacer(minLength: 0)
                Text(stampText(date)).multilineTextAlignment(.trailing)
            }.font(.caption).foregroundStyle(.secondary)
            Text(headline).font(.system(.callout, weight: .semibold)).foregroundStyle(.primary)
                .lineSpacing(1.5).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
        }.padding(.vertical, 4).frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
    }
}

struct SampleUpdates: View {
    let symbols: [String]
    @State private var filter = ""
    private var rows: [(String, String, String)] {
        [("MSFT", "How recurring sales changed the margin mix", "Compare growth in revenue with the operating margin over the last four quarters."),
         ("APP", "Inside the new capital spending plan", "Look at capital spending alongside operating cash flow to see how much cash remained."),
         ("NVDA", "Three questions for the next earnings call", "Did sales accelerate? Did margins keep pace? How much of the earnings turned into cash?"),
         ("AAPL", "A closer look at the cash flow statement", "Review free cash flow, capital spending and net income together."),
         ("IREN", "Why a single day can look different from the month", "Compare the daily move with the last completed month in Pace."),
         ("ASTS", "What a flat close can hide", "Open the candlestick chart to compare the high and low with the closing price.")]
            .filter { symbols.contains($0.0) && (filter.isEmpty || $0.0 == filter) }
    }
    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack {
                if symbols.count > 1 {
                    Picker("Filter sample headlines", selection: $filter) {
                        Text("All companies").tag("")
                        ForEach(symbols.sorted(), id: \.self) { Text($0).tag($0) }
                    }.pickerStyle(.menu)
                    Spacer()
                }
                Caption("Fictional news")
            }.frame(minHeight: 44)
            let shown = rows
            ForEach(shown.indices, id: \.self) { i in
                let item = shown[i]
                DisclosureGroup {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(item.2).font(.subheadline).fixedSize(horizontal: false, vertical: true)
                        if symbols.count > 1 {
                            TickerButton(symbol: item.0) {
                                Label("Research " + item.0, systemImage: "chart.xyaxis.line").font(.footnote.bold()).foregroundStyle(Paint.violet)
                            }
                        }
                    }.padding(.vertical, 6)
                } label: {
                    NewsHeadline(symbol: item.0, date: "2026-10-16", publisher: "Sample press", headline: item.1)
                        .foregroundStyle(Color.primary)
                }
                Divider()
            }
        }
    }
}

struct StoryRow: View {
    let symbol: String
    let date: String
    let headline: String
    let url: URL
    @State private var opened = false
    private var publisher: String {
        let name = url.host?.replacingOccurrences(of: "www.", with: "") ?? "Publisher"
        switch name {
        case "press.example.invalid": return "Sample press"
        case "finance.yahoo.com": return "Yahoo Finance"
        case "seekingalpha.com": return "Seeking Alpha"
        case "barrons.com": return "Barron’s"
        case "cnbc.com": return "CNBC"
        case "marketwatch.com": return "MarketWatch"
        case "reuters.com": return "Reuters"
        default: return name
        }
    }
    var body: some View {
        Button { opened = true } label: {
            NewsHeadline(symbol: symbol, date: date, publisher: publisher, headline: headline)
        }.buttonStyle(.plain).accessibilityHint("View source and sharing options")
        .contextMenu {
            ShareLink(item: url)
            Button("Copy link", systemImage: "doc.on.doc") { UIPasteboard.general.url = url }
        }
        .sheet(isPresented: $opened) {
            NavigationStack {
                ContentPage {
                    HStack { CompanyMark(symbol: symbol); Text(symbol).bold(); Spacer(); Caption(stampText(date)) }
                    Text(headline).font(.title2.bold()).textSelection(.enabled)
                    if !ResearchCopy.containsService(publisher) { Text(publisher).font(.subheadline.weight(.medium)).foregroundStyle(Paint.green) }
                    Divider()
                    Text("The publisher provided a headline and link only.").font(.footnote).foregroundStyle(.secondary)
                    ShareLink(item: url) {
                        Label("Share story", systemImage: "square.and.arrow.up").frame(maxWidth: .infinity, minHeight: 44)
                    }.buttonStyle(.borderedProminent)
                    Button("Copy link", systemImage: "doc.on.doc") { UIPasteboard.general.url = url; opened = false }
                        .frame(maxWidth: .infinity, minHeight: 44)
                }.toolbar { CloseButton() }
            }.presentationDetents([.medium, .large])
        }
    }
}

private struct Alerts: Decodable {
    struct Event: Decodable, Identifiable {
        let id, title, symbol, detail, created_at: String
        let read_at: String?
    }
    let events: [Event]
}

struct PriceSkeleton: View {
    var body: some View {
        Surface(gap: 14) {
            HStack { Kicker(title: "Checking prices"); Spacer(); ProgressView().controlSize(.small) }
            ForEach(0..<3, id: \.self) { _ in
                HStack(spacing: 12) {
                    RoundedRectangle(cornerRadius: 10).fill(Paint.soft).frame(width: 36, height: 36)
                    VStack(alignment: .leading) {
                        Capsule().fill(Paint.soft).frame(width: 64, height: 11)
                        Capsule().fill(Paint.soft).frame(width: 114, height: 9)
                    }
                    Spacer()
                    Capsule().fill(Paint.green.opacity(0.09)).frame(width: 70, height: 22)
                }.accessibilityHidden(true)
            }
        }
    }
}

struct TodayPage: View {
    @EnvironmentObject private var store: Store
    let data: Snapshot
    @State private var choice = "News"
    @State private var alerts: Alerts?
    @State private var problem: String?
    @State private var attempts = 0
    private var movers: [String] {
        data.symbols.filter { store.quotes[$0]?.change != nil }.sorted {
            abs(store.quotes[$0]?.change ?? 0) > abs(store.quotes[$1]?.change ?? 0)
        }
    }
    private var sections: [String] {
        data.marketEnabled && data.access.features.home == true && data.access.features.news == true
            ? ["News", "Calendar", "Alerts"] : ["Alerts"]
    }
    var body: some View {
        ContentPage {
            HStack {
                TitleBar(name: "Today", count: data.demo ? "Sample session" : Date.now.formatted(.dateTime.weekday(.abbreviated).month().day()))
                Spacer(minLength: 0)
                if data.marketEnabled { Shortcut(module:.discovery, title:"Radar") }
            }
            if data.demo {
                moveSummary
                Picker("Sample feed", selection: $choice) {
                    Text("News").tag("News")
                    Text("Research").tag("Research")
                }.pickerStyle(.segmented)
                if choice == "News" { SampleUpdates(symbols: data.symbols) }
                else {
                    QuoteShelf(symbols: Array(data.symbols.prefix(4)))
                    ToolStrip(tools: [.comparison, .lab])
                }
            } else {
                if data.marketEnabled && data.access.features.home == true { moveSummary }
                if sections.count > 1 {
                    Picker("Feed", selection: $choice) {
                        ForEach(sections, id: \.self) { Text($0).tag($0) }
                    }.pickerStyle(.segmented)
                } else { SectionTitle("Alerts") }
                if choice == "Alerts" || sections.count == 1 {
                    alertList
                } else {
                    let stocks = data.symbols.filter { !$0.contains("/") }
                    FeedPanel(symbols: stocks, events: choice == "Calendar")
                }
            }
        }
    }
    @ViewBuilder private var moveSummary: some View {
        let symbols = movers
        if !symbols.isEmpty {
            MovementBoard(data: data, symbols: symbols)
            PaceShelf(data: data, symbols: symbols)
            if data.access.features.portfolio {
                PortfolioImpact(positions: data.workspace.positions, quotes: store.quotes, sample: data.demo)
            }
        } else if store.updatingPrices {
            PriceSkeleton()
        } else if data.symbols.isEmpty {
            Surface {
                Label("Build your daily view", systemImage: "bookmark").font(.headline)
                Caption("Save companies in Research to see moves, news and upcoming events here.")
                ToolStrip(tools: [.research, .discovery])
            }
        }
        if let message = store.priceMessage { RetryLine(message: message) { store.reloadPrices() } }
    }
    private var alertList: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let alerts {
                if alerts.events.isEmpty { Caption("No saved alerts.") }
                ForEach(alerts.events) { alert in
                    TickerButton(symbol: alert.symbol) {
                        VStack(alignment: .leading, spacing: 5) {
                            Caption(alert.symbol + " · " + stampText(alert.created_at))
                            Text(alert.title).font(.subheadline.weight(.semibold))
                            Text(alert.detail).font(.footnote)
                        }
                    }
                    Divider()
                }
            } else if let problem { RetryLine(message: problem) { attempts += 1 } }
            else { ProgressView("Reading alerts") }
            ModuleRow("Manage alerts", "/alerts")
        }.task(id: attempts) {
            problem = nil
            do { alerts = try await store.request("alerts") }
            catch { if !Task.isCancelled { problem = failureText(error) } }
        }
    }
}

private struct PortfolioImpact: View {
    struct Impact: Identifiable {
        let id: String
        let amount: Double
        let date: Date
    }
    let changes: [Impact]
    let count: Int
    init(positions: [Workspace.Position], quotes: [String: QuoteRow], sample: Bool) {
        var units: [String: Double] = [:]
        for p in positions where p.assetType != "cash" && p.quantity > 0 {
            units[p.symbol, default: 0] += p.quantity
        }
        let now = sample ? (quotes.values.compactMap { $0.date }.max() ?? Date()) : Date()
        count = units.count
        changes = units.compactMap { symbol, quantity -> Impact? in
            guard let row = quotes[symbol], let price = row.price, let date = row.date,
                  let change = row.change, change > -100,
                  now.timeIntervalSince(date) <= 4 * 86400 else { return nil }
            let current = price * quantity
            let amount = current - current / (1 + change / 100)
            guard amount.isFinite else { return nil }
            return Impact(id: symbol, amount: amount, date: date)
        }.sorted { abs($0.amount) > abs($1.amount) }
    }

    var body: some View {
        if count > 0 {
            VStack(alignment: .leading, spacing: 7) {
                if !changes.isEmpty {
                    let net = changes.reduce(0.0) { $0 + $1.amount }
                    HStack {
                        Label("Estimated move", systemImage: "chart.pie.fill").font(.subheadline.weight(.medium))
                        Spacer()
                        Text((net > 0 ? "+" : "") + money(net)).font(.system(.headline, design: .rounded))
                            .monospacedDigit().foregroundStyle(Paint.direction(net)).privacySensitive()
                    }
                    DisclosureGroup("Impact by holding · \(changes.count) of \(count)") {
                        ForEach(changes) { item in
                            TickerButton(symbol: item.id) {
                                VStack(alignment: .leading, spacing: 3) {
                                    ValueLine(item.id, money(item.amount))
                                    Caption(item.date.formatted(date: .abbreviated, time: .shortened))
                                }
                            }
                        }
                        Caption("Based on reported changes and current units. Quote times can differ. Excludes cash, trades and quotes older than four days.")
                    }.font(.footnote).tint(Color.secondary)
                } else {
                    Caption("No recent changes available for your holdings yet.")
                }
            }.padding(12).background(Paint.soft, in: RoundedRectangle(cornerRadius: 12))
        }
    }
}
