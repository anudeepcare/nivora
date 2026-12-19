import SwiftUI
import Charts

struct TechnicalLevels: View {
    let study: CompanyStudy
    let advanced: Bool
    @State private var mode = 0
    private struct Item: Identifiable {
        let id: String
        let value: Double
    }
    private var levels: [Item] {
        let m = study.model
        var data: [Item] = []
        func add(_ name: String, _ d: Datum) {
            if let n = d.numeric, n > 0 { data.append(Item(id: name, value: n)) }
        }
        switch mode {
        case 1:
            for row in m["advanced"]["fib"]["levels"].list {
                if let ratio = row["ratio"].numeric { add(number(ratio * 100, digits: 1) + "%", row["price"]) }
            }
        case 2:
            let pivot = m["professional"]["pivots"]
            for key in ["r2","r1","p","s1","s2"] { add(key == "p" ? "Pivot" : key.uppercased(), pivot[key]) }
        default:
            add("EMA 20", m["price"]["ema20"])
            if advanced {
                for n in [20,50,100,200] { add("SMA \(n)", m["professional"]["ma\(n)"]) }
            }
            add("WMA 50w", m["technical"]["wma50Week"])
            add("WMA 200w", m["technical"]["wma200Week"])
        }
        return data.sorted { $0.value > $1.value }
    }
    var body: some View {
        let m = study.model
        let rows = levels
        let last = m["closing"]["last"].numeric
        SectionTitle("Price levels")
        if advanced {
            Picker("Price reference", selection: $mode) {
                Text("Averages").tag(0)
                Text("Fibonacci").tag(1)
                Text("Pivots").tag(2)
            }.pickerStyle(.segmented)
        }
        if mode == 1 {
            let fib = m["advanced"]["fib"]
            Caption("Swing low " + fib["lowDate"].text + " · high " + fib["highDate"].text)
        } else if mode == 0 {
            Caption("Daily averages use sessions. Weekly averages use completed weeks.")
        } else { Caption("Source session · " + m["professional"]["pivots"]["date"].text) }
        if let last, last > 0, !rows.isEmpty {
            let extent = rows.map { abs($0.value / last - 1) }.max() ?? 0
            ValueLine("Close · " + m["closing"]["to"].text, money(last,study.currency))
            VStack(spacing: 11) {
                ForEach(rows) { level in
                    let gap = level.value / last - 1
                    let color = gap > 0 ? Paint.violet : Paint.green
                    HStack(spacing: 6) {
                        Text(level.id).fontWeight(.medium).frame(minWidth: 75, alignment: .leading)
                        GeometryReader { proxy in
                            let half = proxy.size.width / 2
                            let length = half * CGFloat(abs(gap) / max(extent,0.00001))
                            ZStack(alignment: .leading) {
                                Capsule().fill(Color.secondary.opacity(0.10)).frame(height: 5)
                                Capsule().fill(color).frame(width: length, height: 5).offset(x: gap < 0 ? half-length : half)
                                Rectangle().fill(.secondary).frame(width: 1,height: 12).offset(x: half)
                            }
                        }.frame(height: 12).accessibilityHidden(true)
                        Text(money(level.value, study.currency)).frame(minWidth: 74, alignment: .trailing)
                        Text(pct(gap*100)).foregroundStyle(color).frame(minWidth: 66,alignment: .trailing)
                    }.font(.footnote.monospacedDigit()).accessibilityElement(children: .combine)
                }
            }
            Caption("Percentage distance from the close. Left is below, right is above.")
        } else { Caption("No comparable levels for this period.") }
        if advanced {
            let p = m["professional"]
            SectionTitle("Risk and momentum")
            let metrics = [("roc5","5 sessions"), ("roc120","120 sessions"), ("roc252","1 year"),
                           ("vol10","10-day volatility"), ("vol30","30-day volatility"), ("vol90","90-day volatility"),
                           ("currentDrawdown","Drawdown"), ("distanceHigh","From yearly high"), ("distanceLow","From yearly low")]
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 126, maximum: 240), spacing: 16, alignment: .topLeading)], spacing: 15) {
                ForEach(metrics.indices, id: \.self) { i in
                    let metric = metrics[i]
                    Readout(name: metric.1, value: figure(p[metric.0].numeric,"%"))
                }
            }
            Caption("Returns use closing prices. Volatility is annualized.")
        }
    }
}

struct SimulationResult: View {
    let result: Datum
    var body: some View {
        let history = result["history"].list
        if let reason = result["reason"].string { Caption(reason) }
        if !history.isEmpty {
            Text(result["months"].text + " contributions · " + result["costBps"].text + " bps").font(.headline)
            Chart {
                ForEach(["fixed","adaptive"], id: \.self) { key in
                    ForEach(history.indices, id: \.self) { i in
                        if let n = history[i][key].numeric {
                            LineMark(x: .value("Month", history[i]["month"].text), y: .value("USD",n))
                                .foregroundStyle(by: .value("Strategy", key == "fixed" ? "Fixed" : "Pace"))
                                .lineStyle(StrokeStyle(lineWidth: 2, dash: key == "fixed" ? [] : [5,3]))
                        }
                    }
                }
            }.chartXAxis(.hidden).frame(height: 175)
            Caption((history.first?["month"].text ?? "") + " – " + (history.last?["month"].text ?? ""))
            ForEach(["fixed","adaptive"], id: \.self) { key in
                let row = result[key]
                Divider()
                ValueLine(key == "fixed" ? "Fixed monthly" : "Pace model", figure(row["value"].numeric,"money"))
                HStack {
                    Readout(name: "Deposited", value: figure(row["contributed"].numeric,"money"))
                    Readout(name: "Costs", value: figure(row["costs"].numeric,"money"))
                    Readout(name: "Drawdown", value: figure(row["drawdown"].numeric,"%"))
                }
            }
            Branch(title: "Monthly observations", value: result["history"])
            Branch(title: "Complete simulation", value: result)
        }
        Branch(title: "Limitations", value: result["limitations"])
    }
}
