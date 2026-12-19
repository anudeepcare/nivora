import SwiftUI

struct FrontDoor: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dynamicTypeSize) private var type
    let begin: (Bool) -> Void
    @State private var page: Module?
    @State private var feature = 0
    private let stories = ["See what changed in your companies, from margins to the next earnings date.",
                           "Explore how today’s price compares with completed monthly readings.",
                           "See which positions drive your returns and test a change before you act."]
    var body: some View {
        GeometryReader { box in
            let wide = box.size.width >= 730 && type < .accessibility1
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    HStack {
                        Brand(large: true)
                        Spacer()
                        Button { begin(false) } label: {
                            Text("Sign in").font(.subheadline.bold()).padding(.horizontal, 18).frame(minHeight: 44)
                        }.aurynGlass()
                    }
                    Spacer(minLength: 0)
                    if wide {
                        HStack(spacing: 26) {
                            invitation
                            Illustration(phase: feature).frame(maxWidth: 460)
                        }
                    } else {
                        Illustration(phase: feature).frame(maxWidth: min(370, max(178, box.size.height * 0.36)))
                            .frame(maxWidth: .infinity)
                        invitation
                    }
                    Spacer(minLength: 0)
                    HStack {
                        Button("How it works") { page = Module("How it works", "/about") }
                        Spacer()
                        Button("Privacy") { page = Module("Privacy", "/privacy") }
                        Spacer()
                        Button("Help") { page = Module("Help", "/help") }
                    }.font(.footnote.weight(.medium)).frame(minHeight: 44)
                }.padding(.horizontal, 24).padding(.vertical, 12)
                    .frame(maxWidth: 980, minHeight: box.size.height).frame(maxWidth: .infinity)
            }.scrollBounceBehavior(.basedOnSize)
        }
        .background(RadialGradient(colors: [Paint.violet.opacity(0.12), Paint.green.opacity(0.035), Paint.paper],
                                   center: .topTrailing, startRadius: 8, endRadius: 580).ignoresSafeArea())
        .sheet(item: $page) { NativeDestination(module: $0) }
    }
    private func featureButton(_ index: Int, _ name: String, _ icon: String, _ tint: Color) -> some View {
        Button { feature = index } label: {
            VStack(spacing: 6) {
                Image(systemName: icon).font(.headline).foregroundStyle(tint)
                Text(name).font(.footnote.weight(.semibold))
            }.frame(maxWidth: .infinity, minHeight: 60).padding(.vertical, 3)
                .background(feature == index ? tint.opacity(0.11) : Paint.paper.opacity(0.9), in: RoundedRectangle(cornerRadius: 14))
                .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(feature == index ? tint.opacity(0.56) : Paint.hairline))
        }.buttonStyle(.plain).accessibilityAddTraits(feature == index ? .isSelected : [])
    }

    private var invitation: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: -4) {
                Text("Know what")
                Text("you own.").foregroundStyle(Paint.green)
            }.font(.system(.largeTitle, design: .serif, weight: .bold))
                .padding(.vertical, 2).accessibilityElement(children: .combine)
            VStack(alignment: .leading, spacing: 10) {
                let layout = type.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout(spacing: 6))
                layout {
                    featureButton(0, "Atlas", "square.3.layers.3d", Paint.violet)
                    featureButton(1, "Pace", "chart.line.uptrend.xyaxis", Paint.green)
                    featureButton(2, "Portfolio", "chart.pie", Paint.amber)
                }
                Text(stories[feature]).font(.subheadline).foregroundStyle(.secondary).lineSpacing(2)
                    .fixedSize(horizontal: false, vertical: true).frame(minHeight: 44, alignment: .topLeading)
            }
            Button("Create an account") { begin(true) }.buttonStyle(SolidAction())
            let actions = type >= .xxLarge ? AnyLayout(VStackLayout(spacing: 2)) : AnyLayout(HStackLayout(spacing: 8))
            actions {
                Button { store.sample() } label: {
                    Label("Try the demo", systemImage: "play.circle.fill")
                        .frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle())
                }
                Button { page = Module("Portfolio check", "/portfolio-check") } label: {
                    Label("Portfolio check", systemImage: "chart.pie.fill")
                        .frame(maxWidth: .infinity, minHeight: 44).contentShape(Rectangle())
                }.foregroundStyle(Paint.green).accessibilityIdentifier("welcome.exposure")
            }
            .font(.subheadline.weight(.semibold))
        }.frame(maxWidth: 440).sensoryFeedback(.selection, trigger: feature)
    }
}

struct Illustration: View {
    let phase: Int
    @Environment(\.accessibilityReduceMotion) private var reduced
    var body: some View {
        Canvas { context, size in
            let s = min(size.width / 350, size.height / 235)
            context.scaleBy(x: s, y: s)
            let gold = Color(red: 0.98, green: 0.68, blue: 0.21)
            let teal = Color(red: 0.04, green: 0.67, blue: 0.59)
            let amethyst = Color(red: 0.43, green: 0.32, blue: 0.91)
            let colors = [amethyst, teal, gold]
            for i in (0...2).reversed() {
                let color = colors[(phase + i) % 3]
                let y = CGFloat(78 + i * 43)
                func point(_ a: CGFloat, _ b: CGFloat) -> CGPoint {
                    CGPoint(x: 175 + 141 * (a-b), y: y + 59 * (a+b-1))
                }
                var slab = Path()
                slab.move(to: point(0, 0))
                slab.addLine(to: point(1, 0))
                slab.addLine(to: point(1, 1))
                slab.addLine(to: point(0, 1))
                slab.closeSubpath()
                context.stroke(slab.offsetBy(dx: 0, dy: 6), with: .color(color), style: StrokeStyle(lineWidth: 10, lineJoin: .round))
                context.fill(slab.offsetBy(dx: 0, dy: 6), with: .color(color))
                context.stroke(slab, with: .color(.white.opacity(0.9)), style: StrokeStyle(lineWidth: 8, lineJoin: .round))
                context.fill(slab, with: .linearGradient(Gradient(colors: [.white, color.opacity(0.6)]), startPoint: point(0, 1), endPoint: point(1, 0)))
                for k in 1...7 {
                    let a = CGFloat(k)/8
                    var grid = Path()
                    grid.move(to: point(0, a)); grid.addLine(to: point(1, a))
                    grid.move(to: point(a, 0)); grid.addLine(to: point(a, 1))
                    context.stroke(grid, with: .color(color.opacity(0.4)), lineWidth: 0.65)
                }
                if i == 0 {
                    let points: [CGPoint] = [.init(x: 82, y: 86), .init(x: 120, y: 78), .init(x: 153, y: 82),
                                             .init(x: 175, y: 54), .init(x: 204, y: 62), .init(x: 239, y: 30), .init(x: 272, y: 13)]
                    var line = Path()
                    line.addLines(points)
                    var shade = line
                    shade.addLine(to: CGPoint(x: 272, y: 88))
                    shade.addLine(to: CGPoint(x: 169, y: 118))
                    shade.closeSubpath()
                    context.fill(shade, with: .linearGradient(Gradient(colors: [color.opacity(0.74), .clear]), startPoint: points[6], endPoint: CGPoint(x: 272,y: 118)))
                    context.stroke(line, with: .color(color), style: StrokeStyle(lineWidth: 3.8, lineCap: .round, lineJoin: .round))
                    for p in [points[3],points[6]] {
                        let dot = Path(ellipseIn: CGRect(x: p.x-5, y: p.y-5, width: 10, height: 10))
                        context.fill(dot, with: .color(p.x > 250 ? gold : color))
                        context.stroke(dot, with: .color(.white), lineWidth: 2)
                    }
                }
            }
        }.aspectRatio(CGFloat(350)/235, contentMode: .fit)
            .shadow(color: Paint.violet.opacity(0.18), radius: 15, y: 12)
            .id(phase).transition(.opacity).animation(reduced ? nil : .easeInOut(duration: 0.25), value: phase)
            .accessibilityHidden(true)
    }
}

struct AuroraPanel<Content: View>: View {
    var tint: Color = Paint.green
    @ViewBuilder let content: () -> Content
    var body: some View {
        VStack(alignment: .leading, spacing: 11) { content() }
            .frame(maxWidth: .infinity, alignment: .leading).padding(16)
            .background(LinearGradient(colors: [tint.opacity(0.13), tint.opacity(0.04), Paint.violet.opacity(0.065)],
                                       startPoint: .topLeading, endPoint: .bottomTrailing),
                        in: RoundedRectangle(cornerRadius: 21, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 21).strokeBorder(tint.opacity(0.14)))
    }
}

struct Readout: View {
    let name: String
    let value: String
    var color: Color = .primary
    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(name).font(.caption).foregroundStyle(.secondary)
            Text(value).font(.system(.headline, design: .rounded)).monospacedDigit()
                .foregroundStyle(color).minimumScaleFactor(0.76)
        }.frame(maxWidth: .infinity, alignment: .leading).accessibilityElement(children: .combine)
    }
}
