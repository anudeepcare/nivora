"""Run shared Swift layout calculations with stand-in intrinsic sizes, without a renderer."""
from NewsChecks import declaration
from pathlib import Path
import subprocess, tempfile

def program():
    source = r"""
import Foundation
#if canImport(CoreGraphics)
import CoreGraphics
#endif
struct ProposedViewSize {
    let width: CGFloat?
    let height: CGFloat?
    init(width: CGFloat?, height: CGFloat?) { self.width = width; self.height = height }
    init(_ size: CGSize) { self.width = size.width; self.height = size.height }
    static let unspecified = ProposedViewSize(width: nil, height: nil)
}
enum Anchor { case topLeading, leading }
final class Item {
    let width: CGFloat
    var measurements = 0
    var frame = CGRect.zero
    init(_ width: CGFloat) {self.width = width}
    func sizeThatFits(_ size: ProposedViewSize) -> CGSize {
        measurements += 1
        let w = max(1, min(size.width ?? width, width))
        return CGSize(width: w, height: 20 * ceil(width / w))
    }
    func place(at p: CGPoint, anchor: Anchor, proposal: ProposedViewSize) {
        let h = proposal.height!
        frame = CGRect(x: p.x, y: p.y - (anchor == .leading ? h / 2 : 0), width: proposal.width!, height: h)
    }
}
protocol Layout {}
typealias Subviews = [Item]
"""
    source += "\n".join(declaration("Design", name) for name in [
        'private struct ChoiceWidths','private struct ChoiceLayout','private struct MeasureFit',
        'private struct MeasureLayout','func parseStamp(','func stampText('])
    return source + r"""
func validate(_ items:[Item], _ bounds:CGRect) {
    for i in items.indices {
        let frame = items[i].frame
        precondition(frame.minX >= bounds.minX - 0.01 && frame.minY >= bounds.minY - 0.01 && frame.maxX <= bounds.maxX + 0.01 && frame.maxY <= bounds.maxY + 0.01)
        for other in items[..<i] {
            let overlap = frame.intersection(other.frame)
            precondition(overlap.isNull || overlap.width < 0.01 || overlap.height < 0.01)
        }
    }
}

var checks = 0
for large in [false,true] {
    for width in [112,176,218,262,294,323,358,664,900].map({ CGFloat($0) }) {
        for label in [58,142,219,307] {
            for amount in [16,62,127,310,513] {
                let items = [Item(CGFloat(label)), Item(CGFloat(amount))]
                let layout = MeasureLayout(large:large)
                var cache = layout.makeCache(subviews:items)
                let size = ProposedViewSize(width:width,height:nil)
                let result = layout.sizeThatFits(proposal:size,subviews:items,cache:&cache)
                let before = items.map { $0.measurements }
                let bounds = CGRect(origin:CGPoint(x:9,y:19), size:result)
                layout.placeSubviews(in:bounds,proposal:size,subviews:items,cache:&cache)
                validate(items, bounds)
                precondition(before == items.map { $0.measurements })
                if large { precondition(items[1].frame.minY > items[0].frame.maxY) }
                checks += 1
            }
        }
        let choices = [Item(51),Item(68),Item(106),Item(77)]
        let segment = ChoiceLayout(readingLarge:large)
        var group = segment.makeCache(subviews:choices)
        for screen in [width,650,width] {
            let size = ProposedViewSize(width:screen,height:nil)
            let result = segment.sizeThatFits(proposal:size,subviews:choices,cache:&group)
            let before = choices.map { $0.measurements }
            let bounds = CGRect(origin:CGPoint(x:41,y:19),size:result)
            segment.placeSubviews(in:bounds,proposal:size,subviews:choices,cache:&group)
            validate(choices,bounds)
            precondition(before == choices.map { $0.measurements })
            checks += 1
        }
    }
}
precondition(parseStamp("2026-12-18") == parseStamp("2026-12-18T12:00:00.000Z"))
precondition(parseStamp("2026-12-18T06:00:00-06:00") == parseStamp("2026-12-18T12:00:00Z"))
precondition(stampText(nil) == "Date unavailable" && stampText("Invalid") == "Invalid")
precondition(parseStamp("2026-12-18T12:00:00.999Z") != parseStamp("2026-12-18T12:00:00Z"))
print(checks, "label, number and control layout cases passed including reuse at placement. Date checks passed.")
"""
if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp:
        source=Path(tmp)/"LayoutChecks.swift"
        source.write_text(program())
        subprocess.run(["swiftc",str(source),"-o",str(source.with_suffix(""))],check=True)
        subprocess.run([str(source.with_suffix(""))],check=True)
