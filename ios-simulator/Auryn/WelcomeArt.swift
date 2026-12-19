import SwiftUI

struct FrontDoor: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.accessibilityReduceMotion) private var reduced
    @ScaledMetric(relativeTo: .largeTitle) private var titleSize: CGFloat = 43
    let begin: (Bool) -> Void
    @State private var page: Module?
    @State private var feature = 0

    private struct Story {
        let name: String
        let icon: String
        let ink: Color
        let copy: String
        let destination: Module
    }
    private let stories = [
        Story(name: "Atlas", icon: "square.3.layers.3d", ink: Paint.violet,
              copy: "See how a business earns money and what its share price assumes.",
              destination: Module("Decision Atlas", "/sample")),
        Story(name: "Pace", icon: "metronome", ink: Paint.green,
              copy: "Explore the five monthly price zones and the business checks behind each reading.",
              destination: Module("Pace guide", "/pace")),
        Story(name: "Portfolio", icon: "chart.pie.fill", ink: Paint.amber,
              copy: "Check how much of your portfolio sits in your three largest holdings.",
              destination: Module("Portfolio check", "/portfolio-check"))
    ]

    var body: some View {
        GeometryReader { box in
            let width = box.size.width
            let height = box.size.height
            let short = height < 530 && width >= 570 && type < .accessibility1
            let tablet = !short && width >= 680 && type < .accessibility1
            let margin: CGFloat = tablet ? 32 : (width < 360 || short ? 14 : 20)
            ScrollView {
                VStack(spacing: short ? 8 : (tablet ? 22 : 14)) {
                    masthead
                    Spacer(minLength: 0)
                    if short {
                        HStack(alignment: .center, spacing: 18) {
                            hero(tablet: false, short: true, height: height)
                                .frame(width: (width - margin * 2) * 0.43)
                            invitation(tablet: false, short: true)
                        }
                    } else {
                        hero(tablet: tablet, short: false, height: height)
                        invitation(tablet: tablet, short: false)
                        if tablet && height >= 940 { library }
                    }
                    Spacer(minLength: 0)
                    footer
                }
                .padding(.horizontal, margin).padding(.vertical, short ? 4 : 10)
                .frame(maxWidth: short ? CGFloat.infinity : 1000, minHeight: height)
                .frame(maxWidth: .infinity)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .background(Paint.canvas.ignoresSafeArea())
        .sheet(item: $page) { NativeDestination(module: $0) }
    }

    private var masthead: some View {
        let layout = type.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout())
        return layout {
            Brand(large: true)
            Spacer(minLength: 0)
            Button { begin(false) } label: {
                Text("Sign in").font(.subheadline.bold()).padding(.horizontal, 18)
                    .frame(minHeight: 44).contentShape(Capsule())
            }.aurynGlass()
        }
    }

    private func hero(tablet: Bool, short: Bool, height: CGFloat) -> some View {
        let size = titleSize * (tablet ? 1.29 : (short ? 0.69 : 1))
        let title = VStack(alignment: .leading, spacing: -3) {
            Text("Know what")
            Text("you own.").foregroundStyle(Paint.mint)
        }
        .font(.system(size: size, weight: .bold, design: .serif))
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)

        let art = Illustration(phase: feature)
        return PrismPanel(inset: tablet ? 26 : (short ? 12 : 18), gap: 1) {
            if tablet {
                HStack(spacing: 8) {
                    VStack(alignment: .leading, spacing: 14) {
                        Kicker(title: "Investment research", color: Paint.onInk)
                        title
                    }.frame(maxWidth: .infinity, alignment: .leading)
                    art.frame(maxWidth: .infinity)
                }
            } else {
                art.frame(maxWidth: short ? max(146, height * 0.50) : min(406, max(156, height * 0.46)))
                    .frame(maxWidth: .infinity)
                title
            }
        }
    }

    private func invitation(tablet: Bool, short: Bool) -> some View {
        VStack(spacing: short ? 8 : 14) {
            let layout = type >= .xxLarge ? AnyLayout(VStackLayout(spacing: 6)) : AnyLayout(HStackLayout(spacing: 6))
            VStack(spacing: 6) {
                layout {
                    ForEach(stories.indices, id: \.self) { index in
                        featureButton(index, tablet: tablet)
                    }
                }
                let current = stories[feature]
                Button { page = current.destination } label: {
                    HStack(spacing: 10) {
                        Text(current.copy).font(.subheadline).lineSpacing(1)
                            .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        Image(systemName: "arrow.up.right").font(.subheadline.bold())
                            .foregroundStyle(current.ink).frame(width: 32, height: 32)
                            .background(current.ink.opacity(0.11), in: Circle()).accessibilityHidden(true)
                    }.frame(minHeight: 48).padding(.horizontal, 7).contentShape(Rectangle())
                }.buttonStyle(.plain)
                    .accessibilityLabel(current.destination.title + ". " + current.copy)
                    .accessibilityIdentifier("welcome.featureDetail")
            }
            .padding(short ? 7 : 10).background(Paint.paper, in: RoundedRectangle(cornerRadius: 20))
            .overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(Paint.hairline, lineWidth: 0.6).allowsHitTesting(false))
            .shadow(color: Paint.shade, radius: 8, y: 3)

            VStack(spacing: 4) {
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
                }.font(.subheadline.weight(.semibold))
            }.frame(maxWidth: 490)
        }.sensoryFeedback(.selection, trigger: feature)
    }

    private func featureButton(_ index: Int, tablet: Bool) -> some View {
        let story = stories[index]
        let selected = feature == index
        let layout = type >= .xxLarge || tablet ? AnyLayout(HStackLayout(spacing: 8)) : AnyLayout(VStackLayout(spacing: 3))
        return Button {
            withAnimation(reduced ? nil : .easeInOut(duration: 0.24)) { feature = index }
        } label: {
            layout {
                Image(systemName: story.icon).font(.headline).foregroundStyle(story.ink)
                Text(story.name).font(.subheadline.weight(selected ? .bold : .medium))
                    .foregroundStyle(selected ? story.ink : .primary)
            }
            .frame(maxWidth: .infinity, minHeight: tablet ? 60 : 48)
            .background(selected ? story.ink.opacity(0.11) : Color.clear, in: RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(selected ? story.ink.opacity(0.48) : .clear))
            .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityAddTraits(selected ? .isSelected : [])
            .accessibilityIdentifier("welcome." + story.name)
    }

    private var library: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Explore AURYN").font(.title3.bold()).accessibilityAddTraits(.isHeader)
            HStack(alignment: .top, spacing: 14) {
                guide("Pace guide", "Explore P0 to P4", "metronome", Paint.green, "/pace")
                guide("Track record", "Inspect past signals", "clock.arrow.circlepath", Paint.violet, "/track-record")
                guide("Plans", "Compare Free and Pro", "square.stack.3d.up.fill", Paint.amber, "/pricing")
            }
        }
    }
    private func guide(_ name: String, _ detail: String, _ icon: String, _ ink: Color, _ route: String) -> some View {
        Button { page = Module(name, route) } label: {
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Glyph(name: icon, color: ink)
                    Spacer()
                    Image(systemName: "arrow.up.right").foregroundStyle(ink)
                }
                Text(name).font(.headline)
                Text(detail).font(.footnote).foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(14).background(ink.opacity(0.09), in: RoundedRectangle(cornerRadius: 18))
            .multilineTextAlignment(.leading)
        }.buttonStyle(.plain)
    }
    private var footer: some View {
        let layout = type >= .xxLarge ? AnyLayout(VStackLayout(spacing: 0)) : AnyLayout(HStackLayout(spacing: 12))
        return layout {
            Button("How it works") { page = Module("How it works", "/about") }.frame(minHeight: 44)
            Spacer(minLength: 0)
            Button("Privacy") { page = Module("Privacy", "/privacy") }.frame(minHeight: 44)
            Spacer(minLength: 0)
            Button("Help") { page = Module("Help", "/help") }.frame(minHeight: 44)
        }.font(.footnote.weight(.medium)).frame(maxWidth: 490)
    }
}

// The same three stones form the company chart, the Pace staircase and an allocation ring.
// All coordinates are in a fixed drawing space and scale with the window.
struct Illustration: View {
    let phase: Int
    private let violet = Color(red: 0.42, green: 0.27, blue: 0.98)
    private let teal = Color(red: 0.02, green: 0.68, blue: 0.62)
    private let amber = Color(red: 0.99, green: 0.55, blue: 0.08)
    private let midnight = Color(red: 0.07, green: 0.06, blue: 0.22)

    var body: some View {
        Canvas { context, size in
            let scale = min(size.width / 360, size.height / 222)
            context.translateBy(x: (size.width - scale * 360) * 0.5, y: (size.height - scale * 222) * 0.5)
            context.scaleBy(x: scale, y: scale)
            let accents = [violet, teal, amber]
            let lights = [Paint.lilac, Paint.mint, Paint.gold]
            ornament(in: &context)
            for tier in (0...2).reversed() {
                let shade = (phase + tier) % 3
                plate(tier, accents[shade], lights[shade], in: &context)
            }
            switch phase {
            case 1: steps(in: &context)
            case 2: allocation(in: &context)
            default: trend(in: &context)
            }
        }
        .aspectRatio(CGFloat(360) / 222, contentMode: .fit)
        .id(phase).transition(.opacity)
        .accessibilityHidden(true).allowsHitTesting(false)
    }

    private func point(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x, y: y) }
    private func face(_ points: CGPoint...) -> Path {
        var p = Path()
        p.addLines(points)
        p.closeSubpath()
        return p
    }
    private func diamond(_ x: CGFloat, _ y: CGFloat, _ radius: CGFloat) -> Path {
        face(point(x, y-radius), point(x+radius, y), point(x, y+radius), point(x-radius, y))
    }
    private func ornament(in ctx: inout GraphicsContext) {
        let rail = face(point(14, 108), point(180, 39), point(346, 108), point(180, 177))
        ctx.stroke(rail, with: .color(Paint.onInk.opacity(0.38)), style: StrokeStyle(lineWidth: 0.9, dash: [2, 5]))
        for (x, y, light) in [(44.0, 45.0, Paint.mint), (303.0, 164.0, Paint.lilac), (73.0, 178.0, Paint.gold)] {
            let shape = diamond(CGFloat(x), CGFloat(y), 4)
            ctx.fill(shape, with: .color(light))
            ctx.stroke(diamond(CGFloat(x), CGFloat(y), 8), with: .color(light.opacity(0.35)), lineWidth: 0.8)
        }
    }
    private func plate(_ tier: Int, _ ink: Color, _ light: Color, in ctx: inout GraphicsContext) {
        let y = CGFloat(74 + tier * 40)
        let top = point(180, y - 51), near = point(180, y + 51)
        let left = point(48, y), right = point(312, y)
        let depth: CGFloat = 9
        let slab = face(top, right, near, left)
        let bottom = point(180, near.y + depth)
        let leftSide = face(left, near, bottom, point(48, y + depth))
        let rightSide = face(right, near, bottom, point(312, y + depth))
        ctx.fill(leftSide, with: .linearGradient(Gradient(colors: [light, ink]), startPoint: left, endPoint: near))
        ctx.fill(rightSide, with: .linearGradient(Gradient(colors: [ink, light]), startPoint: near, endPoint: right))
        ctx.fill(rightSide, with: .color(midnight.opacity(0.30)))
        ctx.fill(slab, with: .linearGradient(Gradient(colors: [light, ink]), startPoint: left, endPoint: right))
        ctx.fill(face(left, near, right), with: .color(.white.opacity(0.15)))
        ctx.fill(face(top, right, point(180, y)), with: .color(.white.opacity(0.10)))

        var grid = Path()
        func project(_ u: CGFloat, _ v: CGFloat) -> CGPoint {
            point(180 + 132 * (u - v), y + 51 * (u + v - 1))
        }
        for column in 1...9 {
            let t = CGFloat(column) / 10
            grid.move(to: project(t, 0))
            grid.addLine(to: project(t, 1))
            grid.move(to: project(0, t))
            grid.addLine(to: project(1, t))
        }
        ctx.stroke(grid, with: .color(midnight.opacity(0.18)), lineWidth: 0.7)
        if tier > 0 {
            let cast = face(point(70, y-8), point(180, y-50), point(290, y-8), point(180, y+27))
            ctx.fill(cast, with: .color(midnight.opacity(0.26)))
            var trace = Path()
            trace.move(to: project(0.34, 0.92))
            trace.addLine(to: project(0.7, 0.92))
            trace.move(to: project(0.77, 0.92))
            trace.addLine(to: project(0.87, 0.92))
            trace.move(to: project(0.92, 0.2))
            trace.addLine(to: project(0.92, 0.65))
            ctx.stroke(trace, with: .color(.white.opacity(0.85)), style: StrokeStyle(lineWidth: 2, lineCap: .round))
        }
        ctx.stroke(slab, with: .color(.white.opacity(0.85)), style: StrokeStyle(lineWidth: 1.4, lineJoin: .round))
    }

    private func trend(in ctx: inout GraphicsContext) {
        let points = [point(91, 81), point(126, 71), point(149, 75), point(179, 45),
                      point(205, 53), point(230, 29), point(268, 12)]
        var line = Path()
        line.addLines(points)
        var fill = line
        fill.addLine(to: point(268, 79))
        fill.addLine(to: point(180, 113))
        fill.closeSubpath()
        ctx.fill(fill, with: .linearGradient(Gradient(colors: [violet, violet.opacity(0.12)]),
                                            startPoint: point(190, 12), endPoint: point(190, 112)))
        let pen = StrokeStyle(lineWidth: 4.3, lineCap: .round, lineJoin: .round)
        ctx.stroke(line.offsetBy(dx: 0, dy: 2.5), with: .color(midnight.opacity(0.28)), style: pen)
        ctx.stroke(line, with: .color(.white), style: pen)
        ctx.fill(diamond(179, 45, 6), with: .color(violet))
        ctx.stroke(diamond(179, 45, 6), with: .color(.white), lineWidth: 1.6)
        ctx.fill(diamond(268, 12, 12), with: .color(Paint.gold.opacity(0.24)))
        ctx.fill(diamond(268, 12, 8), with: .color(Paint.gold))
        ctx.stroke(diamond(268, 12, 8), with: .color(.white), lineWidth: 1.8)
    }

    private func steps(in ctx: inout GraphicsContext) {
        let tones = [Paint.lilac, Color.white, Paint.mint, Paint.gold, violet]
        for i in 0..<5 {
            let x = CGFloat(112 + i * 34), y = CGFloat(85 - i * 4)
            let top = y - CGFloat(9 + i * 10)
            let color = tones[i]
            let cap = face(point(x-13, top), point(x, top-6), point(x+13, top), point(x, top+6))
            let a = face(point(x-13, top), point(x, top+6), point(x, y+6), point(x-13, y))
            let b = face(point(x+13, top), point(x, top+6), point(x, y+6), point(x+13, y))
            ctx.fill(a, with: .color(color))
            ctx.fill(b, with: .color(color))
            ctx.fill(b, with: .color(midnight.opacity(0.35)))
            ctx.fill(cap, with: .color(color))
            ctx.fill(cap, with: .color(.white.opacity(0.32)))
            ctx.stroke(cap, with: .color(.white.opacity(0.75)), lineWidth: 1)
        }
    }
    private func allocation(in ctx: inout GraphicsContext) {
        let parts: [(Double, Double, Color)] = [(-90, 74, violet), (80, 179, teal), (185, 264, .white)]
        for (start, end, ink) in parts {
            var arc = Path()
            arc.addArc(center: .zero, radius: 55, startAngle: .degrees(start), endAngle: .degrees(end), clockwise: false)
            let band = arc.strokedPath(StrokeStyle(lineWidth: 31))
                .applying(CGAffineTransform(a: 1, b: 0, c: 0, d: 0.48, tx: 180, ty: 53))
            for drop in (1...15).reversed() {
                ctx.fill(band.offsetBy(dx: 0, dy: CGFloat(drop)), with: .color(ink))
            }
            ctx.fill(band, with: .color(ink))
            ctx.fill(band, with: .color(.white.opacity(0.25)))
            ctx.stroke(band, with: .color(.white.opacity(0.85)), lineWidth: 1)
        }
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
