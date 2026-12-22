"""Offline issuer-boundary checks for the native reports. Run with python3 Review/ReportChecks.py."""
from pathlib import Path
import shutil
import subprocess
import tempfile

APP = Path(__file__).resolve().parents[1] / "Auryn"


def declaration(file, start):
    source = (APP / (file + ".swift")).read_text()
    begin = source.index("\n" + start) + 1
    return source[begin:source.index("\n}", begin) + 2]


def check_routes():
    menu = declaration("ResearchTools", "struct ResearchSources: View")
    assert '"company-products",["symbol":symbol]' in menu
    assert '"product-entities"' not in menu, "Never use a global text search as issuer evidence"
    assert '"research-coverage",["kind":"kpis","symbol":symbol]' in menu
    renderer = declaration("MarketStudio", "private struct CompanyReport: View")
    for field in ("products", "clusters", "candidates", "moves", "estimates", "surprises",
                  "periods", "dataPoints", "quarters", "holdings", "holders", "kpis"):
        assert '["' + field + '"].list' in renderer, field
    assert "ReportIdentity.accepts(result" in declaration("Evidence", "struct ResourceView: View")
    assert "try Task.checkCancellation()" in declaration("Evidence", "struct ResourceView: View")
    assert "ReportIdentity.accepts(answer" in (APP / "Workspace.swift").read_text()
    print("Issuer-bound menu, response validation and nested collection route checks passed.")


def program():
    return "\n\n".join([
        "import Foundation\nimport CoreFoundation",
        declaration("Design", "func number("),
        declaration("Engine", "struct Datum:"),
        declaration("Design", "func parseStamp("),
        declaration("Design", "func stampText("),
        declaration("Today", "struct PublisherLink:"),
        declaration("Evidence", "enum ResearchCopy {"),
        declaration("Evidence", "private struct ReportPage:"),
        declaration("Evidence", "enum ReportIdentity {"),
        r'''
private func checkPage() async {
    let rows: [[String:Any]] = (0..<1000).map { index in
        ["name":"Asset #\(index)", "title":"Asset #\(index)", "date":"2024-05-01", "value":index,
         "valid":false, "category":"Class \(index)", "diagnostics":"omit"]
    }
    let first = ReportPage(rows, limit: 12)
    precondition(first.entries.count == 12 && first.more)
    let head = first.entries[0]
    precondition(head.title.hasPrefix("Asset #0 · ") && head.id == 0)
    precondition(head.value["name"].missing && head.value["title"].missing && head.value["date"].missing)
    precondition(!head.headingOnly && head.value["value"].numeric == 0 && head.value["valid"].text == "No")
    let next = ReportPage(rows, limit: 12, offset: 12)
    precondition(next.entries.map(\.id) == Array(12..<24) && next.more)
    let tail = ReportPage(rows, limit: 12, offset: 996)
    precondition(tail.entries.map(\.id) == Array(996..<1000) && !tail.more)
    let matches = ReportPage(rows, limit: 12, term: "class 9", offset: 12)
    precondition(matches.entries.first?.id == 901 && matches.more)
    let last = await ReportPage.project(Datum(rows), term: "class 999", limit: 12, offset: 0)
    precondition(last.entries.map(\.id) == [999] && !last.more)
    let filtered = ReportPage(Array(rows.prefix(12)), limit: 12, term: "omit")
    precondition(filtered.entries.isEmpty && !filtered.more)
    let link = "https://www.reuters.com/news"
    let list: [Any] = [link, link, ["name":"North", "provider":"hidden"], [:] as [String: Any],
                       ["debug":"empty"], NSNull(), "—", false, 0, "N/A", "NULL"]
    let page = ReportPage(list, limit: 4)
    precondition(!page.more && page.entries.map(\.id) == [0,2,7,8])
    precondition(page.entries[1].headingOnly && page.entries[1].title == "North")
    print("Nested report pagination, search, headings, empty records, zero and false passed.")
}
await checkPage()
func accepts(_ path: String, _ query: [String:String], _ result: [String:Any]) -> Bool {
    ReportIdentity.accepts(Datum(result), path: path, query: query)
}
let issuer = ["symbol":"APP"]
let apple = ["name":"Siri","handle":"Apple-Siri","relatedStock":"AAPL"]
let products = "company-products"
precondition(!accepts(products, issuer, ["symbol":"AAPL","products":[apple]]))
precondition(!accepts(products, issuer, ["symbol":"APP","products":[apple]]))
precondition(!accepts(products, issuer, ["symbol":"APP","results":[apple]]))
precondition(accepts(products, issuer, ["symbol":"APP","products":[]]))
precondition(accepts(products, ["symbol":"AAPL"], ["symbol":"AAPL","products":[apple]]))
precondition(!accepts(products, issuer, ["symbol":"APP","products":[["name":"Siri","handle":"Apple-Siri","ticker":"AAPL"]]]))
precondition(!accepts(products, ["symbol":"AAPL"], ["symbol":"AAPL","products":[apple,apple]]))
precondition(accepts(products, issuer, ["symbol":"APP","products":[["name":"Sample","handle":"Sample-App"]]]))
precondition(!accepts("company-data", issuer, ["symbol":"APP","dataset":"profile","profile":["ticker":"AAPL"]]))
precondition(!accepts("company-data", ["symbol":"APP","dataset":"earnings"],
                      ["symbol":"APP","dataset":"earnings","earnings":[["ticker":"AAPL"]]]))
let detail = ["value":"Apple-Siri", "mode":"detail"]
precondition(!accepts("product-entities", detail, ["mode":"detail","value":"Apple-Siri","data":["handle":"Other"]]))
precondition(accepts("product-entities", detail, ["mode":"detail","value":"Apple-Siri","data":["handle":"Apple-Siri"]]))
precondition(!accepts("product-app-history", ["handle":"Apple-Siri","metric":"app_rating","days":"30"],
                      ["handle":"Other","metric":"app_rating","days":30]))
let period = ["dataset":"fundamentalsQuarterly"]
for ticker in ["APP","ZETA","IREN","ASTS","NBIS","SAP","HIMS"] {
    let path = "intelligence/" + ticker
    let row: [String: Any] = ["ticker": ticker, "revenue": 0]
    let payload: [String:Any] = ["symbol":ticker, "dataset":"fundamentalsQuarterly", "data":["periods":[row]]]
    precondition(accepts(path,period,payload))
    precondition(!accepts(path,["dataset":"fundamentalsAnnual"],payload))
    precondition(!accepts("intelligence/AAPL",period,payload))
    var wrong = payload
    wrong["data"] = ["periods": [row, ["ticker":"AAPL"]]]
    precondition(!accepts(path,period,wrong))
}
let etf: [String:Any] = ["symbol":"QQQ","dataset":"etfHoldings","data":["holdings":[["ticker":"AAPL"]]]]
precondition(accepts("intelligence/QQQ", ["dataset":"etfHoldings"], etf))
precondition(accepts("intelligence/BRK-B", period, ["symbol":"BRK.B","dataset":"fundamentalsQuarterly"]))
precondition(!accepts("company-data", ["symbol":"APP","dataset":"splits"], ["symbol":"APP","dataset":"dividends"]))
precondition(!accepts("research-evidence/APP", ["kind":"clusters"],
                      ["symbol":"APP","kind":"clusters","clusters":[["ticker":"AAPL"]]]))
precondition(!accepts("research-context/APP", ["kind":"segments"], ["symbol":"APP","kind":"peers"]))
precondition(!accepts("congress", issuer, ["rows":[["symbol":"APP"],["symbol":"AAPL"]]]))
print("Swift report identity checks passed, including class shares and legitimate ETF constituents.")
'''])


if __name__ == "__main__":
    check_routes()
    swift = shutil.which("swift")
    if swift:
        with tempfile.TemporaryDirectory() as folder:
            main = Path(folder) / "main.swift"
            main.write_text(program())
            subprocess.run([swift, str(main)], check=True)
    else:
        print("Swift unavailable. Runtime issuer assertions skipped. Run this script with Swift installed.")
