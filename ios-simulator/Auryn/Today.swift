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
                        if let url = URL(string: article.url), url.scheme == "https", url.host != nil,
                           url.user == nil, url.password == nil {
                            let first = news.first(where: { $0.symbol == article.symbol })?.id == article.id
                            StoryRow(symbol: article.symbol, date: article.date, headline: article.title, url: url,
                                     identifier: first ? "news.headline." + article.symbol : "news.headline")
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
            HStack(alignment: .center, spacing: 8) {
                CompanyMark(symbol: symbol, size: 26)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 7) {
                        Text(symbol).bold().foregroundStyle(Paint.violet).fixedSize()
                        Text(publisher).fixedSize()
                        Spacer(minLength: 0)
                        if !date.isEmpty { Text(stampText(date)).fixedSize() }
                    }
                    VStack(alignment: .leading, spacing: 3) {
                        Text(symbol + " · " + publisher).fontWeight(.medium)
                        if !date.isEmpty { Text(stampText(date)) }
                    }.fixedSize(horizontal: false, vertical: true)
                }
            }.font(.caption).foregroundStyle(.secondary)
            Text(verbatim: headline).font(.system(.callout, weight: .semibold)).foregroundStyle(.primary)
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

// A headline URL identifies a publisher, not a full-text license. Only link a
// coverage record to it when the company, title and publication window agree.
struct CoverageStory: Identifiable {
    let id, symbol, title, date, author: String

    init?(_ row: Datum, preferred: String, search: Bool = false) {
        let cluster = search ? row : row["cluster"]
        let symbols = row["tickers"].list.compactMap(\.string).filter { validTicker($0) && !$0.contains("/") }
        guard let id = row["id"].string, id.range(of: #"^[A-Za-z0-9_-]{1,128}$"#, options: .regularExpression) != nil,
              let title = cluster["title"].string, !title.isEmpty,
              let symbol = symbols.contains(preferred) ? preferred : (search ? symbols.first : nil) else { return nil }
        self.id = id
        self.symbol = symbol
        self.title = ResearchCopy.prose(title)
        let seconds = row["brokeAt"].numeric ?? 0
        let stamp = seconds > 0 && seconds < 253402300800 ? Date(timeIntervalSince1970: seconds).ISO8601Format() : ""
        self.date = row["published"].string ?? stamp
        let source = cluster["storySource"].string ?? row["source"].string
        switch source {
        case "AI", "AI-written story": author = "AI-written story"
        case "ORIGINAL", "Editorial story": author = "Editorial story"
        default: author = "Company story"
        }
    }

    func matches(_ headline: String, on stamp: String) -> Bool {
        guard let published = parseStamp(date), let reported = parseStamp(stamp),
              abs(published.timeIntervalSince(reported)) <= 86400 else { return false }
        func key(_ value: String) -> String {
            value.lowercased().split(whereSeparator: \.isWhitespace).joined(separator: " ")
        }
        return key(title) == key(headline)
    }

    @MainActor static func load(_ symbol: String, store: Store, fresh: Bool) async throws -> ([CoverageStory], String?) {
        let result = try await store.readReport("intelligence/" + symbolPath(symbol), ["dataset":"tickerStories"], refresh: fresh)
        if let reason = ResearchCopy.unavailable(result) { return ([], reason) }
        var ids = Set<String>()
        let rows = result["data"].list.compactMap { CoverageStory($0, preferred: symbol) }.filter { ids.insert($0.id).inserted }
        return (rows, ResearchCopy.preview(result) ? "Partial coverage" : nil)
    }
}

struct CompanyStoryList: View {
    @EnvironmentObject private var store: Store
    let symbol: String
    @State private var stories = [CoverageStory]()
    @State private var note: String?
    @State private var error: String?
    @State private var loading = true
    @State private var attempt = 0
    var body: some View {
        Surface {
            Kicker(title: "Company stories", color: Paint.green)
            if let note { Caption(note) }
            if loading { ProgressView("Loading stories") }
            else if let error { RetryLine(message: error) { attempt += 1 } }
            else if stories.isEmpty && note == nil { Caption("No recent stories for " + symbol + ".") }
            ForEach(stories) { story in
                Divider()
                StoryRow(story: story)
            }
        }.task(id: attempt) {
            guard store.snapshot?.marketEnabled == true else { loading = false; note = "Connect an account for company stories."; return }
            loading = true
            error = nil
            do {
                let value = try await CoverageStory.load(symbol, store: store, fresh: attempt > 0)
                try Task.checkCancellation()
                stories = value.0
                note = value.1
            } catch { if !Task.isCancelled { self.error = failureText(error) } }
            if !Task.isCancelled { loading = false }
        }
    }
}

struct StoryRow: View {
    let symbol, date, headline, publisher, identifier: String
    let url: URL?
    let storyID: String?

    init(story: CoverageStory) {
        symbol = story.symbol
        date = story.date
        headline = story.title
        publisher = story.author
        identifier = "news.story." + story.id
        storyID = story.id
        url = nil
    }

    init(symbol: String, date: String, headline: String, url: URL, identifier: String) {
        self.symbol = symbol
        self.date = date
        self.headline = ResearchCopy.prose(headline)
        self.identifier = identifier
        self.url = url
        storyID = nil
        let host = url.host?.replacingOccurrences(of: "www.", with: "") ?? "Publisher"
        let names = ["press.example.invalid":"Sample press", "finance.yahoo.com":"Yahoo Finance",
                     "seekingalpha.com":"Seeking Alpha", "barrons.com":"Barron’s", "cnbc.com":"CNBC",
                     "marketwatch.com":"MarketWatch", "reuters.com":"Reuters"]
        publisher = names[host] ?? (ResearchCopy.containsService(host) ? "Publisher" : host)
    }

    var body: some View {
        NavigationLink {
            AnyView(NativeNewsReader(article: self))
        } label: {
            HStack(spacing: 12) {
                NewsHeadline(symbol: symbol, date: date, publisher: publisher, headline: headline)
                Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.tertiary)
            }.frame(minHeight: 50).contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityIdentifier(identifier)
            .contextMenu {
                if let url {
                    ShareLink(item: url)
                    Button("Copy link", systemImage: "doc.on.doc") { UIPasteboard.general.url = url }
                } else { ShareLink(item: headline) }
            }
    }
}

private struct NativeNewsReader: View {
    @EnvironmentObject private var store: Store
    let article: StoryRow
    @State private var report: Datum?
    @State private var more: [CoverageStory] = []
    @State private var loading = false
    @State private var note: String?
    @State private var error: String?
    @State private var attempt = 0
    @State private var done = false
    private var symbol: String { article.symbol }
    private var eligible: Bool {
        validTicker(symbol) && !symbol.contains("/") && store.snapshot?.marketEnabled == true &&
            store.snapshot?.access.features.news != false
    }

    var body: some View {
        ContentPage {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 8) {
                    CompanyMark(symbol: symbol, size: 30)
                    Text(symbol).font(.subheadline.bold()).foregroundStyle(Paint.violet)
                    Spacer()
                    if !article.date.isEmpty { Caption(stampText(article.date)) }
                }
                Text(verbatim: article.headline).font(.system(.title2, design: .serif, weight: .bold))
                    .textSelection(.enabled).fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader).accessibilityIdentifier("news.reader")
                HStack {
                    Text(article.publisher).font(.subheadline.weight(.medium)).foregroundStyle(.secondary)
                    Spacer()
                    if let url = article.url {
                        ShareLink(item: url) {
                            Label("Share", systemImage: "square.and.arrow.up").font(.subheadline.bold()).frame(minHeight: 44)
                        }
                        Button { UIPasteboard.general.url = url } label: {
                            Image(systemName: "doc.on.doc").frame(width: 44, height: 44)
                        }.accessibilityLabel("Copy link")
                    }
                }
            }
            if loading { ProgressView("Checking coverage") }
            if let report { StoryText(story: report) }
            else if !loading && article.url != nil && (done || !eligible || store.snapshot?.automaticReports != true) {
                Caption("Only the headline is available from this publisher.")
                if eligible && !done && error == nil && store.snapshot?.automaticReports != true {
                    Button("Find company stories", systemImage: "newspaper") { attempt += 1 }
                    Caption("Uses your research allowance for " + symbol + ".")
                }
            }
            if let note { Caption(note) }
            if let error { RetryLine(message: error) { attempt += 1 } }
            if validTicker(symbol), let data = store.snapshot {
                NavigationLink {
                    AnyView(ResearchDetail(data: data, symbol: symbol, lens: Lens.landing(data, symbol)))
                } label: {
                    Surface {
                        HStack(spacing: 10) {
                            CompanyMark(symbol: symbol)
                            Text("Research " + symbol).font(.subheadline.bold()).multilineTextAlignment(.leading)
                            Spacer(minLength: 0)
                            if let quote = store.quotes[symbol], quote.price != nil {
                                VStack(alignment: .trailing, spacing: 2) {
                                    Text(quote.priceText).font(.subheadline.bold()).monospacedDigit()
                                    if quote.quote?.stale == true { Caption("Older quote") }
                                    else { Change(value: quote.change).font(.caption) }
                                }
                            }
                            Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.secondary)
                        }.frame(minHeight: 44).contentShape(Rectangle())
                    }
                }.buttonStyle(.plain)
            }
            if !more.isEmpty {
                Surface {
                    Kicker(title: "More on " + symbol, color: Paint.green)
                    ForEach(more.prefix(3)) { story in
                        Divider()
                        StoryRow(story: story)
                    }
                }
            }
        }.navigationTitle("News").navigationBarTitleDisplayMode(.inline)
            .toolbar(.visible, for: .navigationBar)
            .task(id: attempt) { await load() }
    }

    @MainActor private func load() async {
        guard !done else { return }
        guard eligible else {
            if article.storyID != nil { note = "Company stories are unavailable for this account." }
            return
        }
        guard article.storyID != nil || store.snapshot?.automaticReports == true || attempt > 0 else { return }
        loading = true
        error = nil
        note = nil
        defer { if !Task.isCancelled { loading = false } }
        do {
            var selected = article.storyID
            if selected == nil {
                let (stories, _) = try await CoverageStory.load(symbol, store: store, fresh: attempt > 1)
                try Task.checkCancellation()
                let matches = stories.filter { $0.matches(article.headline, on: article.date) }
                if matches.count == 1 { selected = matches.first?.id }
                more = stories.filter { $0.id != selected }
            }
            guard let id = selected else { done = true; return }
            let result = try await store.readReport("stories/" + symbolPath(symbol) + "/" + id, refresh: attempt > 0)
            try Task.checkCancellation()
            if let reason = ResearchCopy.unavailable(result) { note = reason; done = true; return }
            let data = result["data"]
            guard data["id"].string == id, data["tickers"].list.contains(where: { $0.string == symbol }) else {
                error = "Couldn’t verify this story for " + symbol + "."
                return
            }
            if ResearchCopy.preview(result) { note = "Partial coverage" }
            report = data
            done = true
        } catch { if !Task.isCancelled { self.error = failureText(error) } }
    }
}

private struct StoryText: View {
    let story: Datum
    private func clean(_ value: Datum) -> String {
        let text = (value.string ?? "")
            .replacingOccurrences(of: #"!\[[^\]]*\]\([^)]*\)"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"\[([^\]]+)\]\([^)]*\)"#, with: "$1", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return ResearchCopy.prose(text)
    }
    private func paragraph(_ text: String) -> some View {
        Text(verbatim: text).font(.body).lineSpacing(4).textSelection(.enabled)
            .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
    }
    var body: some View {
        let summary = clean(story["summarizedContent"])
        let narrative = clean(story["narrativeBody"])
        let timeline = story["timeline"].list.filter { !clean($0["content"]).isEmpty }
            .sorted { ($0["publishedAt"].numeric ?? 0) > ($1["publishedAt"].numeric ?? 0) }
        let views = ["bullishView", "bearishView"].filter { !clean(story[$0]).isEmpty }
        let sources = story["citationLinks"]
        let citations = sources.keys.compactMap { key -> URL? in
            guard key.range(of: #"^doc\d+$"#, options: .regularExpression) != nil,
                  let raw = sources[key].string, let url = URL(string: raw), url.scheme == "https",
                  let host = url.host, !ResearchCopy.containsService(host), url.user == nil, url.password == nil else { return nil }
            return url
        }
        if story["archived"].raw as? Bool == true { Caption("Archived story") }
        if !summary.isEmpty {
            AuroraPanel(tint: Paint.green) {
                Kicker(title: story["storySource"].string == "AI" ? "AI summary" : "Story summary", color: Paint.green)
                paragraph(summary).accessibilityIdentifier("news.summary")
            }
        }
        if !narrative.isEmpty && narrative != summary { paragraph(narrative) }
        if summary.isEmpty && narrative.isEmpty && views.isEmpty && timeline.isEmpty {
            Caption("The publisher supplied only a headline.")
        }
        if !views.isEmpty {
            ResearchColumns(minimum: 280) {
                ForEach(views, id: \.self) { key in
                    Surface {
                        Kicker(title: key == "bullishView" ? "Upside case" : "Downside case",
                               color: key == "bullishView" ? Paint.green : Paint.amber)
                        paragraph(clean(story[key]))
                    }
                }
            }
        }
        if !timeline.isEmpty {
            Surface {
                Kicker(title: "Developments", color: Paint.violet)
                ForEach(timeline.indices, id: \.self) { index in
                    let event = timeline[index]
                    Divider()
                    if let date = event["publishedAt"].numeric, date > 0, date < 253402300800000 {
                        let kind = event["updateType"].string.map { human($0) + " · " } ?? ""
                        Caption(kind + stampText(Date(timeIntervalSince1970: date / 1000).ISO8601Format()))
                    }
                    paragraph(clean(event["content"]))
                }
            }
        }
        if !citations.isEmpty {
            DisclosureGroup("Sources") {
                ForEach(citations.indices, id: \.self) { index in
                    let url = citations[index]
                    SourceButton(destination: url) {
                        Label(url.host ?? "Original source", systemImage: "link")
                            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    }
                }
            }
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
