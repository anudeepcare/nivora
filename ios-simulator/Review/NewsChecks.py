"""Run the app's news, URL and scenario models against offline examples with python3 Review/NewsChecks.py."""
import shutil
import subprocess
import tempfile
from pathlib import Path

APP = Path(__file__).resolve().parents[1] / "Auryn"


def declaration(filename, name):
    text = (APP / (filename + ".swift")).read_text()
    start = text.index("\n" + name) + 1
    return text[start:text.index("\n}", start) + 2]


def test_program():
    return "\n\n".join((
        "import Foundation\nimport CoreFoundation",
        declaration("Design", "func validTicker("),
        declaration("Design", "func researchTicker("),
        declaration("Design", "func number("),
        declaration("Engine", "struct Datum:"),
        declaration("Design", "func parseStamp("),
        declaration("Engine", "struct CompanyStudy:"),
        declaration("Engine", "struct StudyCases "),
        declaration("Evidence", "enum ResearchCopy {"),
        declaration("Evidence", "struct StudyReview {"),
        declaration("Today", "struct PublisherLink:"),
        declaration("Today", "enum Feed {"),
        declaration("MarketStudio", "private func publicationDate("),
        r'''
for code in ["BRK.B", "BTC/USD", "IREN", "NBIS", "ASTS", "SAP", "HIMS"] { precondition(researchTicker(code)) }
for code in ["MKC.V", "AHL.PR.F", "AAC.UN", "GME.WT", "AIR.L", "USD/EUR"] { precondition(!researchTicker(code)) }
let link = PublisherLink("  HTTPS://www.reuters.com/news?a=1&b=%2F#text\n")
precondition(link?.publisher == "Reuters")
precondition(link?.url.absoluteString == "https://www.reuters.com/news?a=1&b=%2F#text")
for address in [nil, "", "https:///path", "file:///tmp/article", "javascript:alert(1)",
                "https://user:pass@site.example/a", "https://user@site.example",
                "https://site.example:65600/a", "//site.example", "https://site.example/a\nb",
                "https://site.example\\@other.example/", "https://bad host.example/",
                "https://sentisense.ai/docs/"] as [String?] {
    precondition(PublisherLink(address, allowHTTP: true) == nil, String(describing: address))
}
let legacy = "http://press.example.invalid/archive"
precondition(PublisherLink(legacy) == nil)
precondition(PublisherLink(legacy, allowHTTP: true)?.url.absoluteString == legacy)

let home = #"""
{
  "news":[
    {"symbol":"APP","date":"2026-10-16","title":"News &amp; notes","url":null},
    {"symbol":"APP","date":"2026-10-16","title":"News & notes!","url":"https://press.example.invalid/1"},
    {"symbol":"APP","date":"2026-10-16","title":"Repeated URL","url":"https://press.example.invalid/1"},
    {"symbol":"APP","date":"2026-10-14","title":"First summary","summary":"Read this.","url":"javascript:alert(1)"},
    {"symbol":"MSFT","date":"2026-10-15","title":"Second summary","url":12},
    {"symbol":"X","date":"2026-10-12","title":"Outside requested symbols","url":"https://other.example/"},
    {"symbol":"APP","date":"2026-10-11","title":" "}
  ],
  "newsFollowed":2,
  "newsReady":true,
  "events":[{"symbol":"APP","date":"2026-10-16","kind":"Earnings","detail":"Before market open","actual":0}]
}
"""#
let feed = try JSONDecoder().decode(Feed.Payload.self, from: Data(home.utf8))
let rows = Feed.Article.ordered((feed.news ?? []).compactMap { Feed.Article($0, symbols: ["APP", "MSFT"]) })
precondition(rows.count == 3 && rows.first?.link?.url.lastPathComponent == "1")
precondition(rows[1].symbol == "MSFT" && rows[1].link == nil)
precondition(rows[2].summary == "Read this." && rows[2].link == nil)
precondition(feed.events?.first?.actual == 0)

let company = #"{"items":[{"date":"2026-10-16","title":"A &amp; B &#x2014; &#36;5","url":"https://press.example.invalid/APP"}]}"#
let payload = try JSONDecoder().decode(Feed.Payload.self, from: Data(company.utf8))
let stock = (payload.items ?? []).compactMap { Feed.Article($0, symbols: ["APP"]) }
precondition(stock.first?.symbol == "APP" && stock.first?.title == "A & B — $5")
precondition(stock.first?.link != nil && stock.first?.hasText == false)
let tracked = "https://press.example.invalid/APP?utm_campaign=weekly#story"
let version = Feed.Article(Datum(["title":"A revised story", "url":tracked,
    "summary":"What &amp; why", "body":"<p>Reported details</p>"]), symbols: ["APP"])
precondition(version?.summary == "What & why" && version?.body == "Reported details")
precondition(version?.link?.url.absoluteString == tracked)
let combined = Feed.Article.ordered(stock + [version].compactMap { $0 })
precondition(combined.count == 1 && combined.first?.hasText == true)
let echo = Feed.Article(Datum(["title":"Update", "summary":"Update", "url":tracked]), symbols: ["APP"])
precondition(echo?.hasText == false && echo?.link != nil)
let sources = [PublisherLink("https://press.example.invalid/story?id=23&utm_medium=email"),
               PublisherLink("https://press.example.invalid/story?id=24")]
precondition(sources[0]?.deduplicationKey != sources[1]?.deduplicationKey)
let denied = Feed.Article(Datum(["title":"No link", "url":"javascript:alert(1)",
    "body":"Coverage &amp; details"]), symbols:["APP"])
precondition(denied?.link == nil && denied?.body == "Coverage & details")

precondition(publicationDate(Datum(1792152000)) == publicationDate(Datum(1792152000000), milliseconds: true))
precondition(publicationDate(Datum(-1)) == nil)
func scenario(_ reference: [String:Any], currency: String = "USD") -> StudyCases {
    let record = Datum(["company": ["symbol":"APP", "currency":"USD"], "quote":["currency":currency]])
    return StudyCases(CompanyStudy(source: record, model: Datum(["reference":reference])))
}
let current: [String:Any] = ["asOf":"2026-10-16", "currency":"USD", "price":100.0, "basis":"settled-close"]
var model: [String:Any] = [
    "reference":current,
    "outcome":["currency":"USD", "method":"Earnings"],
    "cases":[["label":"Bear","value":0.0],["label":"Base","value":110.0],["label":"Bull","value":145.0]]
]
let modeled = scenario(model)
precondition(modeled.source == .model && modeled.settled)
precondition(modeled.rows.map(\.label) == ["Bear","Base","Bull"])
precondition(modeled.rows[0].change == -100 && abs((modeled.rows[1].change ?? 0) - 10) < 0.001)
precondition(scenario(model,currency:"EUR").source == .unavailable)
model["cases"] = [["label":"Base","value":120.0]]
precondition(scenario(model).source == .unavailable)
let published: [String:Any] = ["source":"analyst","currency":"USD","values":[90,110,125],"labels":["Low","Consensus","High"]]
let street = scenario(["reference":current,"referenceRange":published])
precondition(street.source == .analyst && street.rows[1].label == "Consensus")
let historical: [String:Any] = ["source":"history","currency":"USD","values":[78,91,140],"labels":["Bear","Base","Bull"]]
precondition(scenario(["reference":current,"referenceRange":historical]).source == .history)
precondition(scenario([:]).rows.allSatisfy { $0.target == nil && $0.change == nil })

// Model labels are scoped to research surfaces and must never rewrite publisher content.
func reviewCase(_ code: String, _ action: String, growth: Double, burn: Bool = false) -> StudyReview {
    let inputs: [String: Any] = [
        "action": action, "explanation": ["code": code, "detail": "Source explanation"],
        "growthCandidate": true, "brief": ["businessNumbers": ["revenueGrowth": growth]],
        "fundingAssessment": ["operatingBurn": burn, "distress": code == "funding" || code == "insolvency"]
    ]
    return StudyReview(Datum(inputs))
}
let expansion = reviewCase("growthReview", "Review", growth: 92)
precondition(reviewCase("growthReview", "Review", growth: 20).title == "Growth and funding review")
precondition(expansion.title == "Growth and funding review")
precondition(expansion.detail?.contains("92%") == true)
precondition(expansion.detail?.contains("Operations used cash") == false)
precondition(reviewCase("record", "Avoid", growth: 20).title == expansion.title)
precondition(reviewCase("record", "Reduce", growth: 19).title == "Margin and cash flow review")
precondition(reviewCase("record", "Reduce", growth: 92, burn: true).detail?.contains("Operations used cash") == true)
precondition(reviewCase("funding", "Reduce", growth: 150).title == "Funding risk")
precondition(reviewCase("insolvency", "Sell", growth: 150).title == "Acute funding risk")
precondition(reviewCase("insolvency", "Avoid", growth: 150).detail == "Source explanation")
precondition(reviewCase("deterioration", "Reduce", growth: -30).title == "Business deterioration")
precondition(reviewCase("financials", "Review", growth: 90).title == nil)
precondition(StudyReview(.empty).title == nil)
precondition(ResearchCopy.guidance("Reduce") == "Risk review")
precondition(ResearchCopy.guidance("Sell") == "Acute funding risk")
precondition(ResearchCopy.prose("Sell") == "Sell")
precondition(ResearchCopy.modelField("action", in: Datum(["action":"sell"])).text == "sell")
precondition(ResearchCopy.modelField("holding", in: Datum(["entry":"Avoid","holding":"Reduce"])).text == "Risk review")
precondition(ResearchCopy.guidance("The AURYN View is Reduce.").contains("pauses contributions"))
print("News, scenario and business review checks passed.")
'''))


if __name__ == "__main__":
    swift = shutil.which("swift")
    if not swift:
        raise SystemExit("Install a Swift toolchain to run the news model tests.")
    with tempfile.TemporaryDirectory() as folder:
        source = Path(folder) / "main.swift"
        source.write_text(test_program())
        subprocess.run([swift, str(source)], check=True)
