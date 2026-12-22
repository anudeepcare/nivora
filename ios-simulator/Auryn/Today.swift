import SwiftUI

// Only validated public links leave the app. No publisher receives workspace headers.
struct PublisherLink: Identifiable, Sendable {
    let url: URL
    var id: URL { url }

    // Home, company headlines and public link search return HTTPS. Some original citations
    // and channel records use HTTP, which their corresponding web endpoints explicitly allow.
    init?(_ address: String?, allowHTTP: Bool = false) {
        guard let value = address?.trimmingCharacters(in: .whitespacesAndNewlines),
              !value.isEmpty, !value.contains("\\"), value.rangeOfCharacter(from: .controlCharacters) == nil,
              var parts = URLComponents(string: value), let scheme = parts.scheme?.lowercased(),
              scheme == "https" || (allowHTTP && scheme == "http"),
              let host = parts.host, !host.isEmpty, parts.user == nil, parts.password == nil,
              host.rangeOfCharacter(from: .whitespacesAndNewlines.union(.controlCharacters)) == nil,
              !ResearchCopy.containsService(host) else { return nil }
        if let port = parts.port, !(1...65535).contains(port) { return nil }
        parts.scheme = scheme
        guard let url = parts.url, url.host != nil else { return nil }
        self.url = url
    }

    // Compare canonical addresses, but open and share the untouched publisher URL.
    var deduplicationKey: String {
        guard var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return url.absoluteString }
        parts.host = parts.host?.lowercased()
        if parts.port == (parts.scheme == "https" ? 443 : 80) { parts.port = nil }
        parts.fragment = nil
        let fields = (parts.queryItems ?? []).filter { item in
            let name = item.name.lowercased()
            return !name.hasPrefix("utm_") && !["gclid", "fbclid", "mc_cid", "mc_eid"].contains(name)
        }
        parts.queryItems = fields.isEmpty ? nil : fields
        return parts.string ?? url.absoluteString
    }

    var publisher: String {
        let host = url.host?.lowercased() ?? ""
        let name = host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
        switch name {
        case "press.example.invalid": return "Sample press"
        case "finance.yahoo.com": return "Yahoo Finance"
        case "seekingalpha.com": return "Seeking Alpha"
        case "barrons.com": return "Barron’s"
        case "cnbc.com": return "CNBC"
        case "marketwatch.com": return "MarketWatch"
        case "reuters.com": return "Reuters"
        case "sec.gov": return "SEC"
        default: return name
        }
    }
}

enum Feed {
    // The company endpoint returns items without a ticker, the multi-company feed returns news.
    struct Payload: Decodable {
        let news, items: [Datum]?
        let events: [Event]?
        let followed, newsFollowed: Int?
        let eventsReady, newsReady: Bool?
        let issues: [String]?
    }

    struct Article: Identifiable, Sendable {
        let symbol, date, title: String
        let link: PublisherLink?
        let summary: String?
        let body: String?
        var hasText: Bool { summary != nil || body != nil }
        private let hasHeadline: Bool
        // Avoid parsing the publisher's URL on every SwiftUI list diff.
        let id: String
        private var key: String {
            guard hasHeadline else { return id }
            return symbol + "|" + title.lowercased().split(whereSeparator: { !$0.isLetter && !$0.isNumber }).joined(separator: " ")
        }

        init?(_ row: Datum, symbols: ArraySlice<String>) {
            guard let ticker = row["symbol"].string ?? (symbols.count == 1 ? symbols.first : nil),
                  symbols.contains(ticker) else { return nil }
            let headline = row["title"].string?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            let source = PublisherLink(row["url"].string)
            let normalizedTitle: String
            if !headline.isEmpty {
                normalizedTitle = Self.plainText(headline)
            } else if let source {
                normalizedTitle = "Read coverage from " + source.publisher
            } else { return nil }
            title = normalizedTitle
            hasHeadline = !headline.isEmpty
            symbol = ticker
            date = row["date"].string ?? ""
            link = source
            id = source?.deduplicationKey ?? ticker + "|" + normalizedTitle
            // Some articles carry a summary or a full story. A repeated headline
            // isn't a story and must never create an empty intermediate screen.
            func passage(_ raw: String?) -> String? {
                guard let raw else { return nil }
                let text = Self.plainText(raw)
                let plain = text.contains("<")
                    ? text.replacingOccurrences(of: #"<[^>]+>"#, with: " ", options: .regularExpression)
                    : text
                let clean = plain.trimmingCharacters(in: .whitespacesAndNewlines)
                guard !clean.isEmpty, clean.caseInsensitiveCompare(normalizedTitle) != .orderedSame,
                      PublisherLink(clean, allowHTTP: true) == nil else { return nil }
                return ResearchCopy.prose(clean)
            }
            let brief = passage(row["summary"].string ?? row["summarizedContent"].string)
            let text = passage(row["narrativeBody"].string ?? row["body"].string)
            summary = brief
            body = text == brief ? nil : text
        }

        // Large batches can contain HTML, URL metadata and repeated stories.
        // Do that work away from the main actor before publishing the new rows.
        static func prepare(_ rows: [Datum], symbols: ArraySlice<String>) async -> [Self] {
            await Task.detached(priority: .userInitiated) {
                rows.compactMap { Self($0, symbols: symbols) }
            }.value
        }

        static func sortedNews(_ rows: [Self]) async -> [Self] {
            await Task.detached(priority: .userInitiated) { Self.ordered(rows) }.value
        }

        // Prefer a readable copy over an unlinked duplicate. Preserve the publisher’s
        // original path and query when sharing or opening the article.
        static func ordered(_ rows: [Self]) -> [Self] {
            var addresses = Set<String>()
            var titles = Set<String>()
            return rows.sorted {
                if ($0.link == nil) != ($1.link == nil) { return $0.link != nil }
                if $0.hasText != $1.hasText { return $0.hasText }
                if ($0.body != nil) != ($1.body != nil) { return $0.body != nil }
                return $0.date > $1.date
            }.filter {
                guard !addresses.contains($0.id), titles.insert($0.key).inserted else { return false }
                addresses.insert($0.id)
                return true
            }.sorted { $0.date == $1.date ? $0.id < $1.id : $0.date > $1.date }
        }

        // Decode title entities as text only. No HTML renderer or external resources.
        private static let names = ["amp":"&", "quot":"\"", "apos":"'", "lt":"<", "gt":">", "nbsp":" ",
                         "rsquo":"’", "lsquo":"‘", "ldquo":"“", "rdquo":"”", "ndash":"–", "mdash":"—"]
        private static let entityPattern = #"(?i)&(#x[0-9a-f]+|#[0-9]+|[a-z]+);"#
        private static func plainText(_ text: String) -> String {
            guard text.contains("&"), let entity = try? Regex(entityPattern) else { return text }
            return text.replacing(entity) { match in
                let token = String(text[match.range])
                let key = token.dropFirst().dropLast().lowercased()
                if let name = names[key] { return name }
                let hex = key.hasPrefix("#x")
                guard key.hasPrefix("#"), let value = UInt32(key.dropFirst(hex ? 2 : 1), radix: hex ? 16 : 10),
                      value >= 32, let scalar = Unicode.Scalar(value) else { return token }
                return String(scalar)
            }
        }
    }

    struct Event: Decodable, Identifiable {
        let symbol, date, kind, detail: String
        let actual, estimate: Double?
        var id: String { symbol + "|" + date + "|" + kind }
        static func precedes(_ a: Self, _ b: Self) -> Bool {
            if a.date != b.date { return a.date < b.date }
            if a.symbol != b.symbol { return a.symbol < b.symbol }
            return a.kind < b.kind
        }
    }
}

struct FeedSnapshot {
    let news: [Feed.Article]
    let events: [Feed.Event]
    let checked: Int
    let created = Date()
}

private struct FeedFilter: View {
    let symbols: [String]
    @Binding var selection: String

    var body: some View {
        Menu {
            Picker("Company", selection: $selection) {
                Text("All companies").tag("")
                ForEach(symbols.sorted(), id: \.self) { Text($0).tag($0) }
            }
        } label: {
            HStack(spacing: 5) {
                Text(selection.isEmpty ? "All companies" : selection)
                Image(systemName: "chevron.down").font(.caption2.weight(.medium)).accessibilityHidden(true)
            }
            .font(.caption.weight(.medium)).foregroundStyle(Paint.violet)
            .padding(.vertical, 8).padding(.horizontal, 11)
            .aurynGlass(cornerRadius: 18, interactive: true)
            .frame(minHeight: 44).contentShape(Rectangle())
        }
        .accessibilityLabel("Filter by company")
        .accessibilityValue(selection.isEmpty ? "All companies" : selection)
    }
}

struct FeedPanel: View {
    @EnvironmentObject private var store: Store
    let symbols: [String]
    var events = false
    var company = false
    var waitingForPrices = false
    @State private var articles: [Feed.Article] = []
    @State private var schedule: [Feed.Event] = []
    @State private var problem: String?
    @State private var loading = false
    @State private var refreshID = 0
    @State private var shown = 8
    @State private var loadedFeed = ""
    @State private var lastRequest = ""
    @State private var checked = 0
    @State private var filter = ""
    private let key: String
    init(symbols: [String], events: Bool = false, company: Bool = false, waitingForPrices: Bool = false) {
        self.symbols = symbols
        self.events = events
        self.company = company
        self.waitingForPrices = waitingForPrices
        key = symbols.joined(separator: ",") + (events ? "/events" : company ? "/company" : "/news")
    }
    private var feedID: String { store.generation.uuidString + key }
    private var identity: String { feedID + String(refreshID) }

    var body: some View {
        Surface(inset: 14, gap: 0) {
            if symbols.isEmpty {
                Caption("Save a stock to follow company news and events. This feed excludes crypto pairs.")
            } else {
                let news = visibleNews
                let dates = visibleDates
                let count = events ? dates.count : news.count
                header(hasRows: count > 0)
                Divider()
                if (loading || loadedFeed != feedID) && count == 0 {
                    if !waitingForPrices {
                        WaitingLine(events ? "Loading calendar" : "Loading news").padding(.vertical, 10)
                    }
                } else if let problem {
                    RetryLine(message: problem) { refreshID += 1 }.padding(.top, 8)
                } else if count == 0 && loadedFeed == feedID {
                    Caption(emptyMessage)
                        .padding(.vertical, 14)
                }
                LazyVStack(alignment: .leading, spacing: 0) {
                    if events {
                        ForEach(dates.prefix(shown)) { event in
                            VStack(spacing: 0) {
                                CalendarRow(event: event)
                                Divider()
                            }
                        }
                    } else {
                        ForEach(news.prefix(shown)) { article in
                            VStack(spacing: 0) {
                                StoryRow(article: article)
                                Divider()
                            }
                        }
                    }
                }
                if count > shown {
                    Button {
                        shown += 12
                    } label: {
                        Label("Show \(min(12, count - shown)) more", systemImage: "chevron.down")
                            .font(.subheadline.weight(.medium)).frame(maxWidth: .infinity, minHeight: 44)
                    }
                }
                if symbols.count > 1, !loading, loadedFeed == feedID, checked < symbols.count {
                    Text("\(checked) of \(symbols.count) stocks checked")
                        .font(.caption).monospacedDigit().foregroundStyle(Paint.muted).padding(.top, 10)
                }
            }
        }
        .task(id: identity) { await read() }
        .onChange(of: filter) { _, _ in shown = 8 }
    }

    private var emptyMessage: String {
        if filter.isEmpty {
            return events ? "No upcoming events in the next 30 days." : "No recent headlines for this selection."
        }
        return events ? "No events for \(filter) in the next 30 days." : "No recent headlines for \(filter)."
    }

    private var visibleNews: [Feed.Article] {
        guard !events, loadedFeed == feedID else { return [] }
        return filter.isEmpty ? articles : articles.filter { $0.symbol == filter }
    }
    private var visibleDates: [Feed.Event] {
        guard events, loadedFeed == feedID else { return [] }
        return filter.isEmpty ? schedule : schedule.filter { $0.symbol == filter }
    }

    @ViewBuilder private func header(hasRows: Bool) -> some View {
        let title = events ? "Calendar" : company ? "Recent coverage" : "Latest news"
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 5) {
                Text(title).font(.headline).fixedSize().accessibilityAddTraits(.isHeader)
                Spacer(minLength: 0)
                controls(hasRows: hasRows).fixedSize()
            }
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.headline).accessibilityAddTraits(.isHeader)
                controls(hasRows: hasRows)
            }
        }
    }

    private func controls(hasRows: Bool) -> some View {
        HStack(spacing: 4) {
            if symbols.count > 1 {
                FeedFilter(symbols: symbols, selection: $filter)
            }
            Button { refreshID += 1 } label: {
                Group {
                    if loading && hasRows { ActivityMark() }
                    else { Image(systemName: "arrow.clockwise").font(.subheadline.weight(.medium)) }
                }.frame(width: 44, height: 44).contentShape(Rectangle())
            }.accessibilityLabel(events ? "Refresh calendar" : "Refresh news").disabled(loading)
        }
    }

    @MainActor private func read() async {
        guard !Task.isCancelled, !symbols.isEmpty else { return }
        let request = identity
        let epoch = store.generation
        if !symbols.contains(filter) { filter = "" }
        if loadedFeed != feedID {
            articles = []
            schedule = []
            loadedFeed = feedID
            checked = 0
            shown = 8
        }
        problem = nil
        if let value = store.feedCache[key], (refreshID == 0 || lastRequest == request),
           (0..<120).contains(Date().timeIntervalSince(value.created)) {
            articles = value.news
            schedule = value.events
            checked = value.checked
            loading = false
            return
        }
        // Coverage is only rendered when the refresh ends. Avoid publishing
        // intermediate counts for every 30-symbol batch while scrolling.
        var coverageCount = 0
        loading = true
        var nextNews: [Feed.Article] = []
        var nextEvents: [String: Feed.Event] = [:]
        var failure: String?
        var hasResponse = false
        for start in stride(from: 0, to: symbols.count, by: 30) {
            guard !Task.isCancelled, store.generation == epoch, request == identity else { return }
            let batch = symbols.dropFirst(start).prefix(30)
            do {
                let feed: Feed.Payload
                if company, let symbol = batch.first {
                    feed = try await store.request("news", ["symbol": symbol])
                } else {
                    feed = try await store.request("home-feed", ["symbols": batch.joined(separator: ","), "kind": events ? "events" : "news"])
                }
                guard !Task.isCancelled, store.generation == epoch, request == identity else { return }
                let rows = company ? feed.items : feed.news
                guard (events ? feed.events != nil : rows != nil) else { throw RequestFailure(code: 503) }

                let ready = (events ? feed.eventsReady : feed.newsReady) ?? (feed.issues ?? []).isEmpty
                let coverage = company ? 1 : events ? (ready ? (feed.followed ?? 0) : 0) : (feed.newsFollowed ?? 0)
                coverageCount += max(0, min(coverage, batch.count))
                if !ready || coverage != batch.count {
                    failure = events ? "Some event dates are unavailable." : "News coverage is incomplete."
                }
                hasResponse = true
                if events {
                    for event in feed.events ?? [] where batch.contains(event.symbol) {
                        if nextEvents[event.id]?.actual == nil || event.actual != nil { nextEvents[event.id] = event }
                    }
                } else {
                    let prepared = await Feed.Article.prepare(rows ?? [], symbols: batch)
                    guard !Task.isCancelled, store.generation == epoch, request == identity else { return }
                    nextNews.append(contentsOf: prepared)
                }
                // Paint the first batch while larger watchlists continue, without clearing a readable refresh.
                if start + batch.count < symbols.count && articles.isEmpty && schedule.isEmpty {
                    if !nextNews.isEmpty {
                        let preview = await Feed.Article.sortedNews(nextNews)
                        guard !Task.isCancelled, store.generation == epoch, request == identity else { return }
                        articles = preview
                    }
                    schedule = nextEvents.values.sorted(by: Feed.Event.precedes)
                }
            } catch {
                guard !Task.isCancelled, store.generation == epoch else { return }
                failure = failureText(error)
                if let code = (error as? RequestFailure)?.code, [401, 403, 423, 429].contains(code) { break }
            }
        }
        guard !Task.isCancelled, store.generation == epoch, request == identity else { return }
        if hasResponse && (failure == nil || !nextNews.isEmpty || !nextEvents.isEmpty) {
            let ordered: [Feed.Article]
            if nextNews.isEmpty { ordered = [] }
            else { ordered = await Feed.Article.sortedNews(nextNews) }
            guard !Task.isCancelled, store.generation == epoch, request == identity else { return }
            articles = ordered
            schedule = nextEvents.values.sorted(by: Feed.Event.precedes)
        } else if failure != nil && (!articles.isEmpty || !schedule.isEmpty) {
            failure = "Refresh failed. Showing earlier updates."
        }
        checked = coverageCount
        loading = false
        lastRequest = request
        problem = failure
        if failure == nil {
            if store.feedCache.count >= 12, let oldest = store.feedCache.min(by: { $0.value.created < $1.value.created }) {
                store.feedCache.removeValue(forKey: oldest.key)
            }
            store.feedCache[key] = FeedSnapshot(news: articles, events: schedule, checked: checked)
        }
    }
}

private struct CalendarRow: View {
    let event: Feed.Event
    @Environment(\.dynamicTypeSize) private var type
    private var hasOccurred: Bool {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/New_York") ?? .current
        guard let date = parseStamp(event.date) else { return false }
        return calendar.compare(date, to: Date(), toGranularity: .day) != .orderedDescending
    }
    var body: some View {
        let layout = type > .large ? AnyLayout(VStackLayout(alignment: .leading, spacing: 5))
                                  : AnyLayout(HStackLayout(alignment: .top, spacing: 8))
        TickerButton(symbol: event.symbol) {
            HStack(alignment: .top, spacing: 10) {
                CompanyMark(symbol: event.symbol, size: 29)
                VStack(alignment: .leading, spacing: 4) {
                    layout {
                        Text(event.symbol + " · " + event.kind.capitalized).font(.subheadline.weight(.medium))
                            .foregroundStyle(Paint.ink).frame(maxWidth: .infinity, alignment: .leading)
                        Kicker(title: stampText(event.date), color: Paint.green)
                            .monospacedDigit().fixedSize(horizontal: false, vertical: true)
                    }
                    if !event.detail.isEmpty && event.detail.caseInsensitiveCompare(event.kind) != .orderedSame {
                        Text(verbatim: event.detail).font(.footnote).foregroundStyle(Paint.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if event.kind.localizedCaseInsensitiveContains("earn") {
                        if let actual = event.actual, hasOccurred {
                            Text("Reported EPS " + figure(actual)).font(.caption.weight(.medium))
                        } else if let estimate = event.estimate {
                            Text("EPS estimate " + figure(estimate)).font(.caption).foregroundStyle(Paint.muted)
                        }
                    }
                }
            }.padding(.vertical, 12).multilineTextAlignment(.leading)
        }
    }
}

struct NewsHeadline: View {
    let symbol, date, publisher, headline: String
    var opensLink = false
    var opensReader = false
    var body: some View {
        let timestamp = date.isEmpty ? "" : stampText(date)
        VStack(alignment: .leading, spacing: 7) {
            HStack(alignment: .center, spacing: 8) {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 6) {
                        identity
                        if !timestamp.isEmpty {
                            if !publisher.isEmpty || !symbol.isEmpty { Text("·").accessibilityHidden(true) }
                            Text(timestamp)
                        }
                    }.fixedSize()
                    VStack(alignment: .leading, spacing: 4) {
                        identity
                        if !timestamp.isEmpty { Text(timestamp) }
                    }
                }
                if opensLink || opensReader {
                    Spacer(minLength: 0)
                    Image(systemName: opensLink ? "arrow.up.right" : "chevron.right")
                        .font(.caption.weight(.medium)).foregroundStyle(Paint.violet).accessibilityHidden(true)
                }
            }.font(.caption).foregroundStyle(Paint.muted)
            Text(verbatim: ResearchCopy.prose(headline))
                .font(.subheadline.weight(.medium)).foregroundStyle(Paint.ink).lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, alignment: .leading)
        }
        .multilineTextAlignment(.leading).padding(.vertical, 13)
        .frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
    }
    private var identity: some View {
        HStack(spacing: 6) {
            if !symbol.isEmpty {
                CompanyMark(symbol: symbol, size: 23)
                Text(symbol).fontWeight(.medium).foregroundStyle(Paint.violet)
            }
            if !publisher.isEmpty && !ResearchCopy.containsService(publisher) {
                Text(verbatim: publisher).lineLimit(2)
            }
        }
    }
}

private struct StoryRow: View {
    let article: Feed.Article
    @State private var reading = false
    var body: some View {
        if article.hasText {
            Button { reading = true } label: {
                NewsHeadline(symbol: article.symbol, date: article.date, publisher: article.link?.publisher ?? "",
                             headline: article.title, opensReader: true)
                    .frame(minHeight: 48).contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityIdentifier("news.open." + article.symbol)
                .accessibilityHint("Read the story")
                .contextMenu {
                    if let link = article.link {
                        ShareLink(item: link.url)
                        Button("Copy link", systemImage: "doc.on.doc") { UIPasteboard.general.url = link.url }
                    } else { ShareLink(item: article.title) }
                }
                .sheet(isPresented: $reading) {
                    NativeStory(article: article).presentationDragIndicator(.visible)
                }
        } else if let link = article.link {
            SourceButton(destination: link.url) {
                NewsHeadline(symbol: article.symbol, date: article.date, publisher: link.publisher,
                             headline: article.title, opensLink: true)
            }.accessibilityIdentifier("news.open." + article.symbol)
        } else {
            VStack(alignment: .leading, spacing: 0) {
                NewsHeadline(symbol: article.symbol, date: article.date, publisher: "", headline: article.title)
                Caption("Headline only · No publisher link").padding(.bottom, 10)
            }.textSelection(.enabled)
        }
    }
}

private struct NativeStory: View {
    @EnvironmentObject private var store: Store
    let article: Feed.Article
    var body: some View {
        NavigationStack {
            ContentPage {
                HStack(spacing: 9) {
                    CompanyMark(symbol: article.symbol, size: 32)
                    Text(article.symbol).font(.subheadline.weight(.medium)).foregroundStyle(Paint.violet)
                    Spacer(minLength: 0)
                    if !article.date.isEmpty { Caption(stampText(article.date)) }
                }
                Text(verbatim: ResearchCopy.prose(article.title))
                    .font(.system(.title2, design: .serif, weight: .medium)).lineSpacing(3)
                    .fixedSize(horizontal: false, vertical: true).textSelection(.enabled)
                    .accessibilityAddTraits(.isHeader).accessibilityIdentifier("news.reader")
                if let link = article.link {
                    HStack {
                        Text(verbatim: link.publisher).font(.subheadline.weight(.medium)).foregroundStyle(Paint.muted)
                        Spacer()
                        ShareLink(item: link.url) {
                            Label("Share", systemImage: "square.and.arrow.up").font(.subheadline.weight(.medium)).frame(minHeight: 44)
                        }
                    }
                }
                if let brief = article.summary {
                    VStack(alignment: .leading, spacing: 6) {
                        Kicker(title: "Summary", color: Paint.green).accessibilityAddTraits(.isHeader)
                        Text(verbatim: brief).font(.subheadline).foregroundStyle(Paint.ink)
                            .lineSpacing(4).textSelection(.enabled).accessibilityIdentifier("news.summary")
                    }.padding(.leading, 12).overlay(alignment: .leading) {
                        Capsule().fill(Paint.green.opacity(0.38)).frame(width: 2)
                    }
                }
                if let text = article.body {
                    Text(verbatim: text).font(.body).lineSpacing(5).textSelection(.enabled)
                        .fixedSize(horizontal: false, vertical: true).accessibilityIdentifier("news.body")
                }
                if let link = article.link {
                    SourceButton(destination: link.url) {
                        Label("Read at " + link.publisher, systemImage: "arrow.up.right")
                            .font(.subheadline.weight(.medium)).foregroundStyle(Paint.violet)
                            .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
                    }
                }
                if let data = store.snapshot, Lens.news.allowed(data, article.symbol) {
                    NavigationLink {
                        AnyView(ResearchDetail(data: data, symbol: article.symbol, lens: .news))
                    } label: {
                        Label("More news for " + article.symbol, systemImage: "newspaper")
                            .font(.subheadline.weight(.medium)).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                    }
                }
            }.navigationTitle("News").navigationBarTitleDisplayMode(.inline).toolbar { CloseButton() }
                .navigationDestination(for: Ticker.self) { ticker in
                    if let data = store.snapshot {
                        AnyView(ResearchDetail(data: data, symbol: ticker.symbol, lens: ticker.view ?? Lens.landing(data, ticker.symbol)))
                    }
                }
        }
    }
}

struct SampleUpdates: View {
    let symbols: [String]
    @State private var filter = ""
    @Environment(\.dynamicTypeSize) private var type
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
        let layout = type > .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 5))
                                    : AnyLayout(HStackLayout(spacing: 6))
        return Surface(inset: 14, gap: 0) {
            layout {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Fictional news").font(.body.weight(.medium)).accessibilityAddTraits(.isHeader)
                    Text(stampText("2026-10-16")).font(.caption).foregroundStyle(Paint.muted)
                }.frame(maxWidth: .infinity, alignment: .leading)
                if symbols.count > 1 {
                    FeedFilter(symbols: symbols, selection: $filter)
                }
            }.frame(minHeight: 44).padding(.bottom, 5)
            Divider()
            let shown = rows
            if shown.isEmpty { Caption("No sample headlines for this company.").padding(.vertical, 8) }
            ForEach(shown.indices, id: \.self) { i in
                let item = shown[i]
                DisclosureGroup {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(item.2).font(.subheadline).fixedSize(horizontal: false, vertical: true)
                        if symbols.count > 1 {
                            TickerButton(symbol: item.0) {
                                Label("Research " + item.0, systemImage: "chart.xyaxis.line").font(.footnote.weight(.medium)).foregroundStyle(Paint.violet)
                            }
                        }
                    }.padding(.vertical, 6)
                } label: {
                    NewsHeadline(symbol: item.0, date: "", publisher: "", headline: item.1)
                        .foregroundStyle(Color.primary)
                }.id(item.0)
                Divider()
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

struct TodayPage: View {
    @EnvironmentObject private var store: Store
    @Environment(\.horizontalSizeClass) private var width
    @Environment(\.dynamicTypeSize) private var type
    let data: Snapshot
    @State private var choice = "News"
    @State private var alerts: Alerts?
    @State private var alertGeneration: UUID?
    @State private var problem: String?
    @State private var attempts = 0
    private var hasHome: Bool { data.demo || (data.marketEnabled && data.access.features.home == true) }
    private var hasNews: Bool { data.demo || (hasHome && data.access.features.news == true) }
    private func stocks(_ symbols: [String]) -> [String] {
        symbols.filter { !$0.contains("/") && $0.count <= 15 }
    }
    private var canOpenAlerts: Bool { !data.demo && data.access.preview == nil }
    private var sections: [String] {
        if !hasHome { return ["Alerts"] }
        if data.demo { return ["News", "Following", "Markets", "More"] }
        var tabs = hasNews ? ["News", "Following", "Markets", "Calendar"] : ["Following", "Markets"]
        if !canOpenAlerts { tabs.append("Alerts") }
        return tabs
    }

    var body: some View {
        let items = sections
        let current = items.contains(choice) ? choice : items.first ?? "Alerts"
        let symbols = data.symbols
        ContentPage(page: current) {
            pageHeader(items, current: current)
            switch current {
            case "News": news(symbols)
            case "Following": following(symbols)
            case "Markets": markets(symbols)
            case "Calendar": FeedPanel(symbols: stocks(symbols), events: true)
            case "More": ToolStrip(tools: [.research, .comparison, .lab, .watch])
            default: alertList
            }
        }
    }

    private func openAlerts() {
        // MainTabs presents the same inbox used by notification taps.
        // Do not mount a second alert editor or fetch a second copy of its rules.
        if canOpenAlerts { DeviceAlerts.shared.openInbox = true }
        else if !data.demo { choice = "Alerts" }
    }

    private func pageHeader(_ items: [String], current: String) -> some View {
        let day = Date.now.formatted(.dateTime.weekday(.abbreviated).month().day())
        return VStack(alignment: .leading, spacing: 8) {
            DeskHeading(title: "Today", subtitle: day)
            if items.count > 1 {
                AurynTabs(items: items, selection: $choice)
            }
        }
    }

    // The feed should not re-layout on every unrelated quote arriving from
    // search, the screener or a chart opened in another tab.
    private func followedQuotes(_ symbols: [String]) -> [String: QuoteRow] {
        var quotes = [String: QuoteRow](minimumCapacity: symbols.count)
        for symbol in symbols { quotes[symbol] = store.quote(for: symbol) }
        return quotes
    }

    private func news(_ symbols: [String]) -> some View {
        let quotes = followedQuotes(symbols)
        let moves = DayMove.ranked(symbols, quotes: quotes)
        let split = width == .regular && type <= .large && (store.updatingPrices || !moves.isEmpty)
        let layout = split ? AnyLayout(HStackLayout(alignment: .top, spacing: 16))
                           : AnyLayout(VStackLayout(alignment: .leading, spacing: 12))
        return layout {
            VStack(alignment: .leading, spacing: 12) {
                moveSummary(moves, symbols: symbols)
                if !symbols.isEmpty { TodayQuestions(moves:moves, data:data, quotes:quotes) }
            }.frame(maxWidth: .infinity)
            if data.demo {
                SampleUpdates(symbols: symbols)
            } else if !symbols.isEmpty {
                FeedPanel(symbols: stocks(symbols), waitingForPrices: moves.isEmpty && store.updatingPrices)
            }
        }
    }

    @ViewBuilder private func following(_ symbols: [String]) -> some View {
        let quotes = followedQuotes(symbols)
        let moves = DayMove.ranked(symbols, quotes: quotes)
        if !hasNews || symbols.isEmpty { moveSummary(moves, symbols: symbols) }
        if !symbols.isEmpty {
            if data.access.features.portfolio, !moves.isEmpty {
                PortfolioImpact(positions: data.workspace.positions, quotes: quotes,
                                sample: data.demo, showAlerts: openAlerts)
            }
            let priced = moves.map(\.symbol)
            let available = Set(priced)
            let unpriced = symbols.filter { !available.contains($0) }
            PaceShelf(data: data, symbols: priced + unpriced)
            Surface(inset: 14, gap: 0) {
                if !hasNews && !moves.isEmpty {
                    DisclosureGroup("All symbols (\(symbols.count))") { companyList(symbols) }
                } else {
                    Text("Following · \(symbols.count)").font(.body.weight(.medium))
                        .padding(.vertical, 8).accessibilityAddTraits(.isHeader)
                    companyList(symbols)
                }
            }
        }
    }

    private func companyList(_ symbols: [String]) -> some View {
        LazyVStack(spacing: 0) {
            ForEach(symbols, id: \.self) { symbol in
                VStack(spacing: 0) {
                    Divider()
                    CompanyLine(symbol: symbol, row: store.quote(for: symbol))
                }
            }
        }
    }

    @ViewBuilder private func markets(_ symbols: [String]) -> some View {
        let moves = DayMove.ranked(symbols, quotes: followedQuotes(symbols))
        if !moves.isEmpty {
            SectionTitle("Moves across your list")
            QuoteShelf(symbols: moves.prefix(4).map(\.symbol))
        }
        if data.marketEnabled {
            Surface(gap: 0) {
                SourceLane(title: "Daily radar", path: "daily-radar")
                Divider()
                SectorBoard()
            }
            ToolStrip(tools: Module.availableMarkets(data))
        } else {
            Caption("Sample companies and fictional prices")
            ToolStrip(tools: [.comparison, .lab])
        }
    }

    @ViewBuilder private func moveSummary(_ moves: [DayMove], symbols: [String]) -> some View {
        if !moves.isEmpty {
            MovementBoard(data: data, symbols: symbols, moves: moves)
        } else if symbols.isEmpty {
            Surface {
                Label("Your watchlist", systemImage: "bookmark").font(.body.weight(.medium))
                    .accessibilityAddTraits(.isHeader)
                Caption(hasNews ? "Bookmark a company to see its daily moves and news here."
                                : "Bookmark a company to see its daily moves here.")
                NavigationLink {
                    WorkspaceSearch(data: data)
                } label: {
                    Label("Find a company", systemImage: "magnifyingglass")
                }.buttonStyle(SolidAction()).accessibilityIdentifier("today.findCompany")
            }
        } else if store.updatingPrices {
            WaitingLine("Updating your list").frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
        } else if store.priceMessage == nil {
            Caption("Daily changes aren’t available for your list yet.")
        }
        if let message = store.priceMessage { RetryLine(message: message) { store.reloadPrices() } }
    }

    private var alertList: some View {
        Surface(gap: 8) {
            Text("Recent alerts").font(.body.weight(.medium)).accessibilityAddTraits(.isHeader)
            if let problem { RetryLine(message: problem) { attempts += 1 } }
            if let alerts, alertGeneration == store.generation {
                if alerts.events.isEmpty { Caption("No saved alerts.") }
                LazyVStack(alignment: .leading, spacing: 8) {
                    ForEach(alerts.events) { alert in
                        if alert.symbol.uppercased() == "ACCOUNT" || !validTicker(alert.symbol) {
                            alertContent(alert, hasSymbol: false)
                        } else {
                            TickerButton(symbol: alert.symbol) {
                                alertContent(alert, hasSymbol: true)
                            }
                        }
                    }
                }
            } else if problem == nil { WaitingLine("Loading alerts") }
        }.task(id: store.generation.uuidString + String(attempts)) {
            let epoch = store.generation
            problem = nil
            do {
                let result: Alerts = try await store.request("alerts")
                try Task.checkCancellation()
                guard epoch == store.generation else { return }
                alerts = result
                alertGeneration = epoch
            } catch { if !Task.isCancelled && epoch == store.generation { problem = failureText(error) } }
        }
    }

    private func alertContent(_ event: Alerts.Event, hasSymbol: Bool) -> some View {
        let layout = type > .xLarge ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
                                    : AnyLayout(HStackLayout(spacing: 7))
        return VStack(alignment: .leading, spacing: 5) {
            Divider().padding(.bottom, 3)
            layout {
                if hasSymbol {
                    HStack(spacing: 6) {
                        CompanyMark(symbol: event.symbol, size: 23)
                        Text(event.symbol).font(.caption.weight(.medium)).foregroundStyle(Paint.violet)
                    }
                }
                Caption(stampText(event.created_at))
            }
            Text(verbatim: event.title).font(.subheadline.weight(.medium))
            if !event.detail.isEmpty && event.detail.caseInsensitiveCompare(event.title) != .orderedSame {
                Text(verbatim: event.detail).font(.footnote).foregroundStyle(Paint.muted)
            }
        }.multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
    }
}

private struct PortfolioImpact: View {
    @AppStorage("auryn.hideTotals") private var masked = false
    typealias Impact = HoldingDrivers.Impact
    let changes: [Impact]
    let count: Int
    let sample: Bool
    let showAlerts: () -> Void
    init(positions: [Workspace.Position], quotes: [String: QuoteRow], sample: Bool, showAlerts: @escaping () -> Void) {
        let drivers = HoldingDrivers(positions: positions, quotes: quotes, sample: sample)
        changes = drivers.changes
        count = drivers.count
        self.sample = sample
        self.showAlerts = showAlerts
    }

    private func signed(_ amount: Double) -> some View {
        Text(masked ? "•••••" : (amount > 0 ? "+" : "") + money(amount))
            .font(.system(.body, design: .rounded, weight: .medium)).monospacedDigit()
            .foregroundStyle(masked ? Paint.ink : Paint.direction(amount)).privacySensitive()
            .accessibilityLabel(masked ? "Hidden total" : (amount > 0 ? "+" : "") + money(amount))
            .lineLimit(1).minimumScaleFactor(0.72)
    }

    var body: some View {
        if count > 0 {
            Surface(inset: 10, gap: 0) {
                if let top = changes.first {
                    let total = changes.reduce(0.0) { $0 + $1.amount }
                    DisclosureGroup {
                        Divider()
                        HStack {
                            Text("By holding").font(.subheadline.weight(.medium))
                                .accessibilityAddTraits(.isHeader)
                            Spacer(minLength: 0)
                            if !sample {
                                Button(action: showAlerts) {
                                    Label("Alerts", systemImage: "bell")
                                        .font(.footnote.weight(.medium)).frame(minHeight: 44)
                                }
                            }
                        }
                        LazyVStack(alignment: .leading, spacing: 6) {
                            ForEach(changes) { item in
                                VStack(alignment: .leading, spacing: 6) {
                                    if item.id != top.id { Divider() }
                                    impactRow(item)
                                }
                            }
                        }
                        Caption("Estimates use your current units and reported changes. Quote times can differ. Excludes cash, trades and quotes older than four days.")
                    } label: {
                        ViewThatFits(in: .horizontal) {
                            HStack(spacing: 6) {
                                impactLabel.fixedSize()
                                Spacer(minLength: 2)
                                signed(total).fixedSize()
                            }
                            VStack(alignment: .leading, spacing: 5) {
                                impactLabel
                                signed(total)
                            }
                        }
                    }.tint(Paint.violet)
                } else {
                    Caption("No recent changes available for your holdings yet.").padding(.vertical, 8)
                }
            }
        }
    }
    private var impactLabel: some View {
        HStack(spacing: 8) {
            Glyph(name: "chart.pie.fill", color: Paint.violet)
            VStack(alignment: .leading, spacing: 2) {
                Text("Portfolio move").font(.subheadline.weight(.medium))
                let noun = count == 1 ? "holding" : "holdings"
                Text("Estimate · \(changes.count) of \(count) \(noun)").font(.caption).foregroundStyle(Paint.muted)
            }
        }
    }
    private func impactRow(_ item: Impact) -> some View {
        TickerButton(symbol: item.id) {
            VStack(alignment: .leading, spacing: 3) {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 8) {
                        symbol(item.id).fixedSize()
                        Spacer(minLength: 0)
                        signed(item.amount).fixedSize()
                    }
                    VStack(alignment: .leading, spacing: 6) {
                        symbol(item.id)
                        signed(item.amount)
                    }
                }
                Caption(item.date.formatted(date: .abbreviated, time: .shortened))
            }
        }
    }
    private func symbol(_ ticker: String) -> some View {
        HStack(spacing: 7) {
            CompanyMark(symbol: ticker, size: 26)
            Text(ticker).font(.subheadline.weight(.medium))
        }
    }
}

struct HoldingDrivers {
    struct Impact: Identifiable {
        let id: String
        let amount: Double
        let date: Date
        let stale: Bool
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
                  let change = row.dayMove(symbol: symbol), change > -100,
                  date <= now, now.timeIntervalSince(date) <= 4 * 86400 else { return nil }
            guard row.quote?.currency == "USD" else { return nil }
            let previous = symbol.contains("/") ? nil : row.quote?.previousClose
            let reference = previous ?? (price / (1 + change / 100))
            let amount = quantity * (price - reference)
            guard amount.isFinite else { return nil }
            return Impact(id: symbol, amount: amount, date: date, stale: row.quote?.stale == true)
        }.sorted { a, b in
            abs(a.amount) == abs(b.amount) ? a.id < b.id : abs(a.amount) > abs(b.amount)
        }
    }

    var net: Double { changes.reduce(0) { $0 + $1.amount } }
    var coverage: String {
        let label = count == 1 ? "holding" : "holdings"
        return "\(changes.count) of \(count) \(label)"
    }
    var mixedPrices: Bool {
        guard let latest = changes.map({ $0.date }).max() else { return false }
        return changes.contains { $0.stale || latest.timeIntervalSince($0.date) > 86400 }
    }
    static func dollars(_ value: Double) -> String {
        (value >= 0.005 ? "+" : "") + money(abs(value) < 0.005 ? 0 : value)
    }
}

private struct TodayQuestions: View {
    let moves:[DayMove]
    let data:Snapshot
    let quotes:[String:QuoteRow]
    @AppStorage("auryn.hideTotals") private var hidden=false
    @State private var draft=""
    @State private var topic=""
    @State private var opened=false
    @FocusState private var focused:Bool
    private func run(_ q:String) {
        focused=false
        topic=q.trimmingCharacters(in:.whitespacesAndNewlines)
        draft=topic
    }
    private var ticker:String? {
        let value=topic.uppercased().replacingOccurrences(of:"$",with:"")
        let alias=["NVIDIA":"NVDA","APPLOVIN":"APP","NEBIUS":"NBIS","CIPHER":"CIFR"]
        if let code=alias[value] { return code }
        guard !["MOVERS","GAINERS","DOWN","IMPACT"].contains(value) else {return nil}
        return quotes[value] != nil ? value : nil
    }
    private func results() -> [String] {
        let q=topic.lowercased()
        if ["buy","sell","predict","recommend"].contains(where:{q.contains($0)}) { return [] }
        let words=Set(q.uppercased().components(separatedBy:CharacterSet.alphanumerics.union(CharacterSet(charactersIn:"/.-")).inverted))
        let symbols=Set(moves.filter {words.contains($0.symbol)}.map(\.symbol))
        let supported = ["movers","gain","loss","down","up","impact","portfolio","driver","moved"]
        guard !symbols.isEmpty || supported.contains(where:{q.contains($0)}) else {return []}
        if symbols.isEmpty && !words.isDisjoint(with:["WHY","NEWS","FORECAST","FILING"]) { return [] }
        if (hidden || !data.access.features.portfolio) && (q.contains("impact") || q.contains("portfolio")) {return []}
        if !hidden && data.access.features.portfolio && (q.contains("impact") || q.contains("portfolio") || q.contains("driver")) {
            let drivers=HoldingDrivers(positions:data.workspace.positions,quotes:quotes,sample:data.demo)
            return drivers.changes.filter{ symbols.isEmpty || symbols.contains($0.id) }.prefix(6).map { row in
                [row.id,HoldingDrivers.dollars(row.amount),row.stale ? "Older price" : "Estimated move",row.date.formatted()].joined(separator:" · ")
            }
        }
        guard !symbols.isEmpty || ["review","move","up","down","gain","loss"].contains(where:{ q.contains($0) }) else { return [] }
        return moves.filter { row in
            if !symbols.isEmpty && !symbols.contains(row.symbol) { return false }
            if q.contains("down") || q.contains("loss") { return row.change < 0 }
            if q.contains("up") || q.contains("gain") { return row.change > 0 }
            return true
        }.prefix(6).map { row in
            let state=row.stale ? "Older quote" : "Quote"
            return [row.symbol,number(row.change)+"%",state,stampText(row.observed)].joined(separator:" · ")
        }
    }
    var body:some View {
        DisclosureGroup(isExpanded:$opened) {
            if opened {
                VStack(alignment:.leading,spacing:12) {
                    HStack {
                        TextField("Search a followed ticker",text:$draft).focused($focused).onSubmit { run(draft) }.onChange(of:draft) { _,v in if v != topic {topic=""} }.submitLabel(.search)
                        Button { run(draft) } label: {
                            Image(systemName:"arrow.up.circle.fill").font(.title2).frame(width:44,height:44)
                        }.disabled(draft.trimmingCharacters(in:.whitespaces).isEmpty).accessibilityLabel("Ask")
                    }.padding(.leading,12).background(.background,in:RoundedRectangle(cornerRadius:14))
                    LazyVGrid(columns:[GridItem(.flexible()),GridItem(.flexible())],spacing:6) {
                        ForEach(["Movers","Gainers","Down"] + (!hidden && data.access.features.portfolio ? ["Impact"] : []),id: \.self) { label in
                            Button(label){run(label)}.font(.subheadline.weight(.medium)).frame(maxWidth:.infinity,minHeight:44)
                            .background(Paint.green.opacity(topic==label ? 0.14 : 0.045),in:Capsule())
                        }
                    }
                    if let symbol=ticker {
                        NavigationLink {
                            ResearchDetail(data:data,symbol:symbol,lens:.ask,initialAsk:"Overview")
                        } label: {
                            HStack {
                                VStack(alignment:.leading) {
                                    Text(quotes[symbol]?.company?.name ?? symbol).bold()
                                    Text("Open investment case").font(.subheadline)
                                }
                                Spacer()
                                Image(systemName:"arrow.up.right")
                            }.frame(minHeight:52)
                        }
                        Button("Clear"){run("")}
                    } else if !topic.isEmpty {
                        let rows=results()
                        if rows.isEmpty { Caption("No match in the available quotes. Try a symbol you follow or a topic above.") }
                        else {
                            ForEach(rows,id: \.self) { row in
                                let parts=row.components(separatedBy:" · ")
                                VStack(alignment:.leading,spacing:3) {
                                    HStack {
                                        Text(parts.first ?? "").bold()
                                        Spacer()
                                        Text(parts.dropFirst().first ?? "").monospacedDigit().bold()
                                    }
                                    Text(parts.dropFirst(2).joined(separator:" · ")).font(.caption).foregroundStyle(Paint.muted)
                                }
                                Divider()
                            }
                            Caption("Quotes can cover different sessions. They show the move, not its cause.")

                        }
                        Button("Clear"){topic="";draft=""}.frame(minHeight:44)
                    }
                }
            }
        } label:{Label("Explore your stocks",systemImage:"magnifyingglass").font(.headline).foregroundStyle(Paint.green)}
        .padding(.horizontal,14).padding(.vertical,10).background(.thinMaterial,in:RoundedRectangle(cornerRadius:18))
    }
}
