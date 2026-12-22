// Mac only. Runs on the fixture directory after all screenshots have been saved.
import Foundation
import ImageIO
import Vision

func inspect(_ url: URL) -> (String, String) {
    guard let raw = CGImageSourceCreateWithURL(url as CFURL, nil),
          let image = CGImageSourceCreateImageAtIndex(raw, 0, nil) else { return ("fail", "Unreadable PNG") }
    let file = url.lastPathComponent
    if file.contains("-landscape-") != (image.width > image.height) { return ("fail", "Wrong image orientation") }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .fast
    request.recognitionLanguages = ["en-US"]
    request.usesLanguageCorrection = false
    do {
        try VNImageRequestHandler(cgImage: image, orientation: .up, options: [:]).perform([request])
    } catch { return ("fail", "OCR error") }
    let excerpts = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
    let words = excerpts.joined(separator: " ").lowercased()
    let compact = words.filter { $0.isLetter }
    for key in ["licensereviewrequired","sentisense","eodhd"] where compact.contains(key) {
        return ("fail","Internal service marker visible")
    }
    if file.contains("-Feed") {
        let expected = file.contains("FeedReady") || file.contains("FeedPartial")
        if compact.contains("exampleresearch") != expected { return ("fail","Unexpected report visibility") }
        if file.contains("FeedPartial") && !compact.contains("preview") { return ("fail","Missing preview label") }
    }
    if file.hasSuffix("-Politicians.png") && compact.contains("observation") {
        return ("fail","Missing transaction title")
    }
    if file.hasSuffix("-InsiderFilings.png") && (compact.contains("measurevalue") || compact.contains("morefields")) {
        return ("fail", "Insider summary fell back to generic fields")
    }
    if file.hasSuffix("-Segments.png") {
        if words.contains("2,827,248,0 ") || words.contains("2,653,469,0 ") {
            return ("fail","Segment amount split across lines")
        }
        if compact.contains("reportcontext") { return ("review","Check for redundant report context") }
    }
    if file.hasSuffix("-EmptyCompany.png") && compact.contains("retrievedat") && compact.contains("symbol") {
        return ("fail","Empty report exposed raw metadata")
    }
    // Missing terms are review flags only. Vision can miss a label, and the
    // smaller landscape viewport may show only part of a report.
    if file.contains("-portrait-light-") {
        let landmarks = ["InsiderFilings":"jordanlee","Politicians":"examplemember","Segments":"unitedstates",
                         "EmptyCompany":"noadditional","IndicatorRisk":"historicaldailyloss",
                         "IndicatorTrend":"trenddirection","IndicatorFlow":"moneyflow"]
        for (page, marker) in landmarks where file.hasSuffix("-" + page + ".png") {
            if !compact.contains(marker) { return ("review","Confirm the expected report content is visible") }
        }
        if file.hasSuffix("-PaceVisits.png") && !words.contains("2024") {
            return ("review","Verify that dated samples are expanded")
        }
    }
    if words.count < 12 { return ("fail", "Almost no text detected") }
    for pattern in ["unknown test route", "check your connection and retry", "something went wrong", "failed to load", "try signing in again"] {
        if words.contains(pattern) { return ("fail", pattern) }
    }
    if file.hasSuffix("-Pace.png") && !words.contains("forming") && !words.contains("completed") && !words.contains("watch zone") {
        return ("review", "Check that the Pace dashboard is visible")
    }
    if words.contains("…") || words.contains("...") { return ("review", "Possible truncated text") }
    return ("ok", String(excerpts.count) + " detected text regions")
}

let dir = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let images = try FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)
    .filter { $0.pathExtension == "png" }.sorted { $0.lastPathComponent < $1.lastPathComponent }
var log = "capture,status,reason\n"
var errors = 0, manual = 0
for url in images {
    let (status, reason) = autoreleasepool { inspect(url) }
    if status == "fail" { errors += 1; print("OCR failed",url.lastPathComponent,reason) }
    if status == "review" { manual += 1 }
    log += "\(url.lastPathComponent),\(status),\(reason)\n"
}
try log.write(to: dir.appendingPathComponent("visibility.csv"), atomically: true, encoding: .utf8)
print("\(images.count) images inspected, \(errors) errors, \(manual) flagged for review")
if errors > 0 || images.isEmpty { exit(1) }
