// This target is added to the isolated fixture project only. A scroll or a
// state wait may precede a tap. Never retry the tap to make a test pass.
import XCTest

final class NavigationTests: XCTestCase {
#if AURYN_SCROLL_METRICS
    // This block is compiled only for the opt-in, isolated Release run.
    // Keep launch, data preparation and accessibility queries out of each sample.
    @MainActor private func measureReport(_ lens: String, wide: Bool) {
        let app = launch(lens, wide)
        defer { app.terminate() }
        let heading = lens == "Pace" ? "pace.dashboard" : "atlas.reading"
        let controls = app.descendants(matching: .any)
        let price = app.staticTexts["research.price"].firstMatch
        let picker = app.buttons["research.views"].firstMatch
        XCTAssertTrue(controls[heading].firstMatch.waitForExistence(timeout: 20), lens)
        checkView(lens, picker)
        XCTAssertTrue(price.isHittable, lens)
        let top = price.frame.minY
        // Reject empty, stationary or misrouted reports. Once the quote
        // scrolls away the lazy stack may discard its accessibility element.
        app.swipeUp(velocity: .fast)
        let moved = NSPredicate { item, _ in
            guard let quote = item as? XCUIElement else { return false }
            return !quote.exists || quote.frame.minY < top - 40
        }
        let displaced = XCTNSPredicateExpectation(predicate: moved, object: price)
        XCTAssertEqual(XCTWaiter.wait(for: [displaced], timeout: 5), .completed, lens)
        app.swipeDown(velocity: .fast)
        let returned = NSPredicate { item, _ in
            guard let quote = item as? XCUIElement else { return false }
            return quote.exists && quote.isHittable && abs(quote.frame.minY - top) < 8
        }
        let restored = XCTNSPredicateExpectation(predicate: returned, object: price)
        XCTAssertEqual(XCTWaiter.wait(for: [restored], timeout: 5), .completed, lens)
        let options = XCTMeasureOptions()
        options.iterationCount = 5
        measure(metrics: [XCTOSSignpostMetric.scrollingAndDecelerationMetric, XCTClockMetric()], options: options) {
            app.swipeUp(velocity: .fast)
            app.swipeDown(velocity: .fast)
        }
        checkView(lens, picker)
        XCTAssertTrue(price.isHittable, "Scroll did not return to the quote in " + lens)
        XCTAssertLessThan(abs(price.frame.minY - top), 8, "Quote drifted after repeated scrolls in " + lens)
    }

    @MainActor func testScrollPortraitPace() { measureReport("Pace", wide: false) }
    @MainActor func testScrollLandscapePace() { measureReport("Pace", wide: true) }
    @MainActor func testScrollPortraitAtlas() { measureReport("Atlas", wide: false) }
    @MainActor func testScrollLandscapeAtlas() { measureReport("Atlas", wide: true) }
#endif

    @MainActor private func launch(_ page: String, _ wide: Bool, matrix: String? = nil,
                                   savedEmail: Bool = false) -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments += ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["AURYN_REVIEW"] = page
        app.launchEnvironment["AURYN_TEST_EMAIL_READY"] = savedEmail ? "1" : "0"
        app.launchEnvironment["AURYN_WIDE"] = wide ? "1" : "0"
        if let matrix { app.launchEnvironment["AURYN_MATRIX"] = matrix }
        XCUIDevice.shared.orientation = wide ? .landscapeRight : .portrait
        app.launch()
        let orientation = NSPredicate { object, _ in
            guard let element = object as? XCUIElement else { return false }
            let size = element.frame.size
            return min(size.width,size.height) > 0 && (size.width > size.height) == wide
        }
        let ready = XCTNSPredicateExpectation(predicate: orientation, object: app)
        XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 20), .completed, page)
        return app
    }

    @MainActor private func reveal(_ item: XCUIElement, in app: XCUIApplication,
                                   hittable: Bool, file: StaticString = #filePath, line: UInt = #line) {
        // Use short drags inside the content (also on the compact landscape
        // screen) to avoid skipping a target or dragging the modal header.
        for attempt in 0..<10 {
            let exists = item.waitForExistence(timeout: attempt == 0 ? 3 : 0.6)
            if exists {
                if !hittable { return }
                // A scroll view may report a hittable element outside its
                // window. Do not rely on XCTest's implicit scroll on tap.
                let bounds = app.windows.firstMatch.frame
                let rect = item.frame
                let visible = bounds.intersection(rect)
                let enough = !visible.isEmpty && visible.height >= min(30, rect.height * 0.8)
                if enough && item.isHittable { return }
            }
            let reverse = exists && item.frame.midY < app.windows.firstMatch.frame.midY
            // In compact landscape the chart or nested horizontal table
            // can own the centre drag. Use the outer scroll view's gutter.
            let bounds = app.windows.firstMatch.frame
            let x: CGFloat = bounds.width > bounds.height && bounds.height < 500 ? 0.14 : 0.53
            let from = app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: reverse ? 0.39 : 0.73))
            let to = app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: reverse ? 0.73 : 0.39))
            from.press(forDuration: 0.06, thenDragTo: to, withVelocity: .slow, thenHoldForDuration: 0.10)
        }
        print("Visible controls:", app.debugDescription.prefix(10000))
        XCTFail("Cannot reach \(item.description)", file: file, line: line)
    }

    @MainActor private func tap(_ item: XCUIElement, in app: XCUIApplication,
                                file: StaticString = #filePath, line: UInt = #line) {
        reveal(item, in: app, hittable: true, file: file, line: line)
        print("Tap", item.identifier, item.frame)
        let window = app.windows.firstMatch
        if item.frame.width > 0 && item.frame.height > 0 && !window.frame.contains(item.frame) {
            let visible = item.frame.intersection(window.frame)
            if !visible.isEmpty {
                window.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: visible.midX - window.frame.minX, dy: visible.midY - window.frame.minY)).tap()
                return
            }
        }
        item.tap()
    }

    @MainActor private func find(_ item: XCUIElement, in app: XCUIApplication,
                                 file: StaticString = #filePath, line: UInt = #line) {
        reveal(item, in: app, hittable: false, file: file, line: line)
    }

    @MainActor private func checkView(_ name: String, _ button: XCUIElement) {
        let value = NSPredicate(format:"value == %@",name)
        let update = XCTNSPredicateExpectation(predicate:value,object:button)
        XCTAssertEqual(XCTWaiter.wait(for:[update],timeout:8),.completed,name)
    }

    // SwiftUI exposes a switch as the entire labelled row. Tap once at
    // the trailing control, including on wide sheets and compact phones.
    @MainActor private func toggle(_ item: XCUIElement, in app: XCUIApplication, to expected: String) {
        reveal(item, in: app, hittable: true)
        XCTAssertTrue(item.isEnabled)
        XCTAssertEqual(item.value as? String, expected == "1" ? "0" : "1")
        let inset = min(28, item.frame.width / 2)
        print("Switch before tap", item.identifier, item.frame, item.value ?? "missing")
        let end = item.coordinate(withNormalizedOffset: CGVector(dx: 1, dy: 0.5))
        end.withOffset(CGVector(dx: -inset, dy: 0)).tap()
        let updated = NSPredicate { object, _ in
            guard let element = object as? XCUIElement else { return false }
            return element.exists && (element.value as? String) == expected
        }
        let change = XCTNSPredicateExpectation(predicate: updated, object: item)
        let result = XCTWaiter.wait(for: [change], timeout: 10)
        XCTAssertEqual(result, .completed, "Expected switch \(item.identifier) = \(expected), observed \(String(describing: item.value))")
    }

    // Exercise the device sheet from both forms. Only the reversible local
    // preference is touched. Never trigger biometrics or submit credentials.
    @MainActor private func checkDeviceSheet(_ app: XCUIApplication) {
        let remember = app.switches["entry.remember"].firstMatch
        let protect = app.descendants(matching: .any)["entry.protect"].firstMatch
        let done = app.buttons["entry.done"].firstMatch
        XCTAssertFalse(remember.exists)
        XCTAssertFalse(protect.exists)
        tap(app.buttons["entry.device"].firstMatch, in: app)
        find(protect, in: app)
        reveal(remember, in: app, hittable: true)
        let ready = XCTNSPredicateExpectation(predicate: NSPredicate { element, _ in
            guard let control = element as? XCUIElement else { return false }
            return control.isHittable && control.isEnabled
        }, object: remember)
        XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 6), .completed)
        let original = remember.value as? String
        XCTAssertTrue(original == "0" || original == "1")
        toggle(remember, in: app, to: original == "1" ? "0" : "1")
        toggle(remember, in: app, to: original == "1" ? "1" : "0")
        tap(done, in: app)
        let hidden = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: done)
        XCTAssertEqual(XCTWaiter.wait(for: [hidden], timeout: 6), .completed)
        XCTAssertFalse(remember.exists)
        XCTAssertFalse(protect.exists)
    }

    @MainActor private func checkFirstImpression(_ app: XCUIApplication) {
        // Do not scroll the landing page to find the value proposition.
        let all = app.descendants(matching: .any)
        let title = all["home.purpose"].firstMatch
        XCTAssertTrue(title.waitForExistence(timeout: 5))
        let unblocked = NSPredicate { item, _ in
            guard let button = item as? XCUIElement else { return false }
            return button.exists && button.isHittable
        }
        let more = all["home.more"].firstMatch
        let ready = XCTNSPredicateExpectation(predicate: unblocked, object: more)
        XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 5), .completed)
        XCTAssertEqual(title.label, "Stock research, at your pace.")
        XCTAssertGreaterThan(title.frame.height, 0)
        XCTAssertTrue(app.frame.insetBy(dx: -1, dy: -1).contains(title.frame))
        for name in ["Pace", "Atlas", "Portfolio"] {
            let card = app.buttons["welcome.lens." + name].firstMatch
            XCTAssertTrue(card.waitForExistence(timeout: 4), name)
            XCTAssertTrue(card.label.localizedCaseInsensitiveContains(name), card.label)
            XCTAssertGreaterThanOrEqual(card.frame.height, 44)
            tap(card, in: app)
            XCTAssertTrue(app.buttons["welcome.guide." + name].firstMatch.waitForExistence(timeout: 3))
        }
        for id in ["home.stock", "home.history", "home.price", "home.revenue", "home.profit",
                   "home.demo", "research.price", "research.views"] {
            XCTAssertFalse(all[id].firstMatch.exists, "Unexpected quote or chart control on home: " + id)
        }
        let samples = ["NVDA", "NVIDIA", "MSFT", "Microsoft", "AAPL", "Apple", "APP",
                       "AppLovin", "IREN", "ASTS", "AST SpaceMobile"]
        let quote = NSPredicate(format: "label IN %@ OR label CONTAINS %@ OR label CONTAINS %@",
                                samples as NSArray, "$", "%")
        XCTAssertFalse(app.staticTexts.matching(quote).firstMatch.exists)
        XCTAssertFalse(app.staticTexts["Preparing sample report"].exists)
    }

    @MainActor private func checkEntryStyle(_ app: XCUIApplication, heading: String) {
        let items = app.descendants(matching: .any)
        let brand = items["entry.brand"].firstMatch
        XCTAssertTrue(brand.waitForExistence(timeout: 5))
        let title = items["entry.heading"].firstMatch
        XCTAssertTrue(title.waitForExistence(timeout: 5))
        XCTAssertEqual(title.label, heading)
    }

    @MainActor private func openFeaturedReport(_ app: XCUIApplication, name: String) {
        tap(app.buttons["home.more"].firstMatch, in: app)
        tap(app.buttons["home." + name.lowercased()].firstMatch, in: app)
        let picker = app.buttons["research.views"].firstMatch
        XCTAssertTrue(picker.waitForExistence(timeout: 8), name)
        checkView(name, picker)
        XCTAssertEqual(picker.label, "Switch research view for NVDA")
        let id = name == "Pace" ? "pace.dashboard" : "atlas.reading"
        find(app.descendants(matching: .any)[id].firstMatch, in: app)
        find(app.buttons["demo.close"].firstMatch, in: app)
    }

    @MainActor private func openSampleCharts(_ app: XCUIApplication) {
        let controls = app.descendants(matching: .any)
        tap(controls["home.more"].firstMatch, in: app)
        let item = NSPredicate(format: "identifier == %@ OR label == %@", "home.samples", "Sample charts")
        tap(controls.matching(item).firstMatch, in: app)
        find(controls["home.stock"].firstMatch, in: app)
        find(controls["home.history"].firstMatch, in: app)
    }

    @MainActor private func checkPublicEntry(_ wide: Bool) {
        let app = launch("Home", wide)
        defer { app.terminate() }
        checkFirstImpression(app)
        let controls = app.descendants(matching: .any)
        tap(app.buttons["home.login"].firstMatch, in: app)
        checkEntryStyle(app, heading: "Welcome back")
        find(controls["entry.email"].firstMatch, in: app)
        find(controls["entry.password"].firstMatch, in: app)
        find(app.buttons["entry.primary"].firstMatch, in: app)
        checkDeviceSheet(app)
        tap(app.buttons["entry.forgot"].firstMatch, in: app)
        find(app.buttons["entry.back"].firstMatch, in: app)
        find(controls["entry.email"].firstMatch, in: app)
        XCTAssertFalse(controls["entry.password"].firstMatch.exists)
        XCTAssertFalse(controls["entry.protect"].firstMatch.exists)
        XCTAssertFalse(controls["entry.device"].firstMatch.exists)
        tap(app.buttons["entry.back"].firstMatch, in: app)
        find(controls["entry.password"].firstMatch, in: app)
        tap(app.buttons["entry.home"].firstMatch, in: app)
        find(app.buttons["home.login"].firstMatch, in: app)
        // Open each destination directly, then cover both ways of leaving
        // the sample workspace without authenticating.
        openFeaturedReport(app, name: "Atlas")
        tap(app.buttons["demo.close"].firstMatch, in: app)
        checkFirstImpression(app)
        openFeaturedReport(app, name: "Pace")
        tap(app.buttons["demo.workspace"].firstMatch, in: app)
        find(app.buttons["auryn.tools"].firstMatch, in: app)
        tap(app.buttons["demo.exit"].firstMatch, in: app)
        find(app.buttons["home.login"].firstMatch, in: app)
        checkFirstImpression(app)
    }

    @MainActor private func checkPublicSignup(_ wide: Bool) {
        let app = launch("Home", wide)
        defer { app.terminate() }
        let controls = app.descendants(matching: .any)
        tap(app.buttons["home.signup"].firstMatch, in: app)
        checkEntryStyle(app, heading: "Create account")
        find(controls["entry.email"].firstMatch, in: app)
        find(controls["entry.password"].firstMatch, in: app)
        find(controls["entry.confirm"].firstMatch, in: app)
        find(app.buttons["entry.primary"].firstMatch, in: app)
        checkDeviceSheet(app)
        tap(app.buttons["entry.switch"].firstMatch, in: app)
        find(app.buttons["entry.forgot"].firstMatch, in: app)
        XCTAssertFalse(controls["entry.confirm"].firstMatch.exists)
        tap(app.buttons["entry.switch"].firstMatch, in: app)
        find(controls["entry.confirm"].firstMatch, in: app)
        tap(app.buttons["entry.home"].firstMatch, in: app)
        checkFirstImpression(app)
        openSampleCharts(app)
        tap(controls["home.samples.close"].firstMatch, in: app)
        checkFirstImpression(app)
        openSampleCharts(app)
        let company = controls["home.stock"].firstMatch
        find(company, in: app)
        checkView("NVDA", company)
        tap(company, in: app)
        // UIKit can expose native menu items by their title on older iOS.
        let microsoft = NSPredicate(format: "identifier == %@ OR label BEGINSWITH %@ OR label == %@",
                                    "home.symbol.MSFT", "Microsoft", "MSFT")
        tap(controls.matching(microsoft).firstMatch, in: app)
        checkView("MSFT", company)
        for (mode, label) in [("revenue", "Sample annual revenue for Microsoft"),
                              ("profit", "Sample annual net income for Microsoft"),
                              ("price", "Sample closing prices for Microsoft")] {
            tap(controls["home." + mode].firstMatch, in: app)
            let chart = NSPredicate(format: "identifier == %@ AND label == %@", "home.history", label)
            XCTAssertTrue(controls.matching(chart).firstMatch.waitForExistence(timeout: 5), label)
            checkView("MSFT", company)
        }
        tap(app.buttons["home.demo"].firstMatch, in: app)
        find(controls["pace.dashboard"].firstMatch, in: app)
        let picker = app.buttons["research.views"].firstMatch
        checkView("Pace", picker)
        XCTAssertEqual(picker.label, "Switch research view for MSFT")
        find(app.buttons["demo.workspace"].firstMatch, in: app)
        tap(app.buttons["demo.close"].firstMatch, in: app)
        find(app.buttons["home.login"].firstMatch, in: app)
        checkFirstImpression(app)
    }

    @MainActor private func checkResearch(_ wide: Bool) {
        // Dated local examples. The held and unheld paths have different
        // price headers, different report lengths and different risk values.
        checkResearchSwitches(wide, symbol: "APP", price: "$270.87", losses: [
            "Confidence 95%, VaR 0.9%, Tail loss 1.43%",
            "Confidence 99%, VaR 1.75%, Tail loss 2.07%"
        ])
        checkResearchSwitches(wide, symbol: "IREN", price: "$42.80", losses: [
            "Confidence 95%, VaR 0.86%, Tail loss 1.39%",
            "Confidence 99%, VaR 1.73%, Tail loss 2.09%"
        ])
    }

    @MainActor private func checkResearchSwitches(_ wide: Bool, symbol: String, price: String, losses: [String]) {
        let app = launch("Research", wide)
        defer { app.terminate() }
        let controls = app.descendants(matching: .any)
        let picker = app.buttons["research.views"].firstMatch
        let quote = app.staticTexts["research.price"].firstMatch
        let dashboard = controls["pace.dashboard"].firstMatch

        @MainActor func verify(_ name: String) {
            // Do not use reveal() here. Scrolling to find the quote would
            // hide a stale offset or an empty viewport after changing lenses.
            let tab = app.buttons["lens." + name].firstMatch
            let ready = NSPredicate { item, _ in
                guard let button = item as? XCUIElement else { return false }
                return button.exists && button.isSelected && button.isHittable
            }
            let priced = NSPredicate { item, _ in
                guard let label = item as? XCUIElement else { return false }
                return label.exists && label.isHittable && label.label.contains(price)
            }
            let active = XCTNSPredicateExpectation(predicate: ready, object: tab)
            let visible = XCTNSPredicateExpectation(predicate: priced, object: quote)
            let selection = NSPredicate(format: "value == %@", name)
            let selected = XCTNSPredicateExpectation(predicate: selection, object: picker)
            XCTAssertEqual(XCTWaiter.wait(for: [selected, active, visible], timeout: 8), .completed, symbol + " " + name)
            XCTAssertGreaterThanOrEqual(quote.frame.minY, tab.frame.maxY, name)
            XCTAssertLessThanOrEqual(quote.frame.minY - tab.frame.maxY, 2 * tab.frame.height, name)
            XCTAssertEqual(picker.label, "Switch research view for " + symbol)
            checkView("Collapsed", app.buttons["research.quoteDetails"].firstMatch)
        }

        @MainActor func open(_ name: String) {
            tap(picker, in: app)
            tap(app.buttons["menu." + name], in: app)
            verify(name)
        }

        @MainActor func business() {
            open("Business")
            let annual = app.buttons["Annual"].firstMatch
            reveal(annual, in: app, hittable: true)
            XCTAssertTrue(annual.isSelected)
            for period in ["Quarterly", "Trailing", "Annual"] {
                let button = app.buttons[period].firstMatch
                tap(button, in: app)
                XCTAssertTrue(button.isSelected, period)
                XCTAssertEqual(annual.isSelected, period == "Annual")
            }
            reveal(app.staticTexts["Financial history"].firstMatch, in: app, hittable: true)
        }

        tap(app.buttons["pace." + symbol].firstMatch, in: app)
        checkView("Pace", picker)
        find(dashboard, in: app)
        let details = app.buttons["research.quoteDetails"].firstMatch
        let range = app.buttons["research.range"].firstMatch
        reveal(details, in: app, hittable: true)
        checkView("Collapsed", details)
        XCTAssertFalse(range.exists)
        tap(details, in: app)
        checkView("Expanded", details)
        reveal(range, in: app, hittable: true)
        checkView("Collapsed", range)
        tap(range, in: app)
        checkView("Expanded", range)
        recordScreen(app, symbol + " · quote and closing range")
        tap(range, in: app)
        checkView("Collapsed", range)
        tap(details, in: app)
        checkView("Collapsed", details)
        let closed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: range)
        XCTAssertEqual(XCTWaiter.wait(for: [closed], timeout: 6), .completed)

        if symbol == "APP" {
            tap(app.buttons["lens.Atlas"], in: app)
            verify("Atlas")
            tap(app.buttons["lens.Pace"], in: app)
            verify("Pace")
            find(dashboard, in: app)
            // Complete the owner fixture's full research menu. These are
            // read-only visits. Never save a note or submit a question.
            for name in ["Chart", "Value", "Technicals", "Analysts", "News", "Notes", "Ask", "Atlas"] {
                open(name)
            }
            open("Options")
            find(app.buttons["options.loaded"], in: app)
            let strike = NSPredicate(format: "label BEGINSWITH %@ AND label CONTAINS %@", "Strike ", "Volume ")
            tap(app.buttons.matching(strike).firstMatch, in: app)
            let sheet = app.navigationBars["Contract details"].firstMatch
            XCTAssertTrue(sheet.waitForExistence(timeout: 8))
            tap(app.buttons["Done"].firstMatch, in: app)
            let dismissed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: sheet)
            XCTAssertEqual(XCTWaiter.wait(for: [dismissed], timeout: 6), .completed)

            open("Ownership")
            reveal(app.staticTexts["Reported positions"].firstMatch, in: app, hittable: true)
            tap(app.buttons["Show more (2)"].firstMatch, in: app)
            let lastHolder = controls.matching(NSPredicate(format: "label CONTAINS %@", "Sample fund 8")).firstMatch
            reveal(lastHolder, in: app, hittable: true)
            recordScreen(app, "APP · expanded positions")
        } else {
            business()
            let history = app.buttons["Business history"].firstMatch
            tap(history, in: app)
            checkView("Expanded", history)
            let growth = NSPredicate(format: "label CONTAINS %@ AND (label CONTAINS %@ OR value CONTAINS %@)",
                                     "Annualized revenue growth", "15.13%", "15.13%")
            reveal(controls.matching(growth).firstMatch, in: app, hittable: true)
            recordScreen(app, "IREN · expanded business history")
        }
        // The whole ownership table can fit at once on a large tablet.
        if min(app.frame.width, app.frame.height) < 600 {
            XCTAssertFalse(quote.exists && quote.isHittable)
        }

        open("Indicators")
        recordScreen(app, symbol + " · immediately after switching to Indicators")
        reveal(app.staticTexts["Trend direction"].firstMatch, in: app, hittable: true)
        tap(app.buttons["Risk"].firstMatch, in: app)
        // Require both values on each confidence row, regardless of layout.
        for row in losses {
            reveal(controls.matching(NSPredicate(format: "label == %@", row)).firstMatch,
                   in: app, hittable: true)
        }
        recordScreen(app, symbol + " · risk")
        if symbol == "APP" { business() }
        open("Pace")
        if symbol == "APP" && app.frame.width < 600 {
            // Scrolling exposes more tabs without silently changing the report.
            let strip = app.scrollViews["research.strip"].firstMatch
            XCTAssertTrue(strip.waitForExistence(timeout: 8))
            let pace = app.buttons["lens.Pace"].firstMatch
            strip.swipeLeft()
            checkView("Pace", picker)
            XCTAssertFalse(pace.isHittable)
            for _ in 0..<6 where !pace.isHittable { strip.swipeRight() }
            XCTAssertTrue(pace.isHittable)
            tap(app.buttons["lens.Atlas"].firstMatch, in: app)
            verify("Atlas")
            tap(pace, in: app)
            verify("Pace")
        }
        find(dashboard, in: app)
    }

    @MainActor private func checkScreen(_ wide: Bool) {
        let app = launch("Screener",wide)
        tap(app.buttons["preset.Quote price"],in:app)
        find(app.staticTexts["screen.matches"], in: app)
        let menu = app.buttons["Market view"].firstMatch
        tap(menu, in: app)
        tap(app.buttons["ETF screener"].firstMatch, in: app)
        checkView("ETF screener", menu)
        let cost = app.buttons["preset.Expense ratio"].firstMatch
        tap(cost, in: app)
        find(app.staticTexts["screen.matches"], in: app)
        XCTAssertTrue(cost.isSelected)
        tap(menu, in: app)
        tap(app.buttons["Insider activity"].firstMatch, in: app)
        checkView("Insider activity", menu)
        let row = app.buttons["Reported activity for APP"].firstMatch
        reveal(row, in: app, hittable: true)
        checkView("Collapsed", row)
        tap(row, in: app)
        checkView("Expanded", row)
        let date = NSPredicate(format: "label CONTAINS %@", "Latest transaction")
        reveal(app.descendants(matching: .any).matching(date).firstMatch, in: app, hittable: true)
        tap(row, in: app)
        checkView("Collapsed", row)
        app.terminate()
    }

    @MainActor private func checkRecord(_ wide: Bool) {
        let app = launch("Portfolio",wide)
        tap(app.buttons["portfolio.Transactions"],in:app)
        tap(app.buttons["Record transaction"].firstMatch, in: app)
        XCTAssertTrue(app.navigationBars["Record transaction"].waitForExistence(timeout: 10))
        app.terminate()
    }

    @MainActor private func checkTools(_ wide: Bool) {
        let app = launch("Today",wide)
        // Change the actual Today page, not just the selected label.
        tap(app.buttons["Calendar"].firstMatch, in: app)
        XCTAssertTrue(app.buttons["Refresh calendar"].firstMatch.waitForExistence(timeout: 8))
        XCTAssertTrue(app.buttons["Calendar"].firstMatch.isSelected)
        tap(app.buttons["News"].firstMatch, in: app)
        XCTAssertTrue(app.buttons["Refresh news"].firstMatch.waitForExistence(timeout: 8))
        XCTAssertTrue(app.buttons["News"].firstMatch.isSelected)

        // Alerts and radar now live in Tools. Exercise the actual menu.
        tap(app.buttons["auryn.tools"], in: app)
        tap(app.buttons["tool/alerts|"].firstMatch, in: app)
        let delivery = app.buttons.matching(identifier: "alerts.delivery")
        XCTAssertTrue(delivery.firstMatch.waitForExistence(timeout: 10))
        XCTAssertEqual(delivery.count, 1)
        tap(app.buttons["Done"].firstMatch, in: app)
        XCTAssertTrue(app.buttons["auryn.tools"].waitForExistence(timeout: 8))
        tap(app.buttons["auryn.tools"],in:app)
        tap(app.buttons["tool/discover|"].firstMatch,in:app)
        XCTAssertTrue(app.navigationBars["Market radar"].waitForExistence(timeout: 10))
        tap(app.buttons["Done"].firstMatch,in:app)
        XCTAssertTrue(app.buttons["auryn.tools"].waitForExistence(timeout: 8))
        app.terminate()

        // Read-only fixture. Exercise consent controls without saving a rule,
        // requesting APNs authorization or attempting a test delivery.
        let alerts = launch("Alerts", wide)
        tap(alerts.buttons["alerts.delivery"].firstMatch, in: alerts)
        let preset = alerts.buttons["alerts.portfolioPreset"].firstMatch
        find(preset, in: alerts)
        XCTAssertTrue(preset.isEnabled)
        let automatic = alerts.switches["alerts.automatic"].firstMatch
        let email = alerts.switches["alerts.email"].firstMatch
        find(automatic, in: alerts)
        XCTAssertEqual(automatic.value as? String, "0")
        XCTAssertFalse(alerts.buttons["alerts.connect"].exists)
        toggle(automatic, in: alerts, to: "1")
        XCTAssertFalse(preset.exists)
        find(alerts.buttons["alerts.saveDelivery"].firstMatch, in: alerts)
        find(email, in: alerts)
        XCTAssertEqual(email.value as? String, "0")
        toggle(email, in: alerts, to: "1")
        XCTAssertFalse(alerts.buttons["alerts.testEmail"].exists)
        alerts.terminate()

        // A separate mock represents a previously saved email preference.
        // Stop at the confirmation. The fixture also rejects all notification writes.
        let saved = launch("Alerts", wide, savedEmail: true)
        defer { saved.terminate() }
        tap(saved.buttons["alerts.delivery"].firstMatch, in: saved)
        tap(saved.buttons["alerts.testEmail"].firstMatch, in: saved)
        let confirm = saved.buttons["Send test email"].firstMatch
        XCTAssertTrue(confirm.waitForExistence(timeout: 6))
        XCTAssertTrue(confirm.isHittable)
        recordScreen(saved, "Test email confirmation")
    }

    @MainActor private func checkNews(_ wide: Bool, _ screen: String, _ ticker: String) {
        let app = launch(screen,wide)
        tap(app.buttons["news.open." + ticker].firstMatch,in:app)
        find(app.descendants(matching:.any)["news.reader"].firstMatch,in:app)
        find(app.descendants(matching:.any)["news.summary"].firstMatch,in:app)
        app.terminate()
    }

    @MainActor private func checkExternalHeadline(_ wide: Bool) {
        // APP on Today intentionally has only a link. The test harness declines
        // URL handoff so no real publisher or browser ever sees these fixtures.
        let app = launch("Today",wide)
        tap(app.buttons["news.open.APP"].firstMatch,in:app)
        let alert = app.alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 8))
        XCTAssertTrue(alert.buttons["Copy link"].exists)
        XCTAssertFalse(app.descendants(matching:.any)["news.reader"].firstMatch.exists)
        app.terminate()
    }

    @MainActor private func checkExposure(_ wide: Bool) {
        let app = launch("Home",wide)
        let controls = app.descendants(matching: .any)
        tap(controls["home.more"].firstMatch, in: app)
        let checker = NSPredicate(format: "identifier == %@ OR label == %@", "welcome.exposure", "Portfolio check")
        tap(controls.matching(checker).firstMatch, in: app)
        tap(app.buttons["exposure.example"],in:app)
        find(app.descendants(matching:.any)["exposure.summary"].firstMatch,in:app)
        app.terminate()
    }

    @MainActor private func checkMembers(_ wide: Bool) {
        let app = launch("Account",wide)
        tap(app.buttons["module/owner"],in:app)
        XCTAssertTrue(app.buttons["Refresh members"].waitForExistence(timeout: 10))
        app.terminate()
    }

    @MainActor private func checkCases(_ wide: Bool) {
        let app = launch("Pace", wide)
        let settled = app.buttons["period.confirmed"]
        tap(settled, in: app)
        XCTAssertTrue(settled.isSelected)
        tap(app.buttons["pace.zone.3"], in: app)
        XCTAssertTrue(app.buttons["pace.zone.3"].isSelected)
        tap(app.buttons["period.forming"], in: app)
        XCTAssertTrue(app.buttons["period.forming"].isSelected)
        for key in ["bear", "base", "bull"] {
            let cell = app.buttons["cases." + key].firstMatch
            find(cell, in: app)
            XCTAssertTrue(cell.isEnabled)
            XCTAssertTrue((cell.value as? String)?.contains("%") == true)
        }
        tap(app.buttons["cases.base"].firstMatch, in: app)
        XCTAssertTrue(app.navigationBars["APP · Base"].waitForExistence(timeout: 10))
        app.terminate()
    }

    @MainActor private func checkSearch(_ wide: Bool) {
        let app = launch("Today", wide)
        tap(app.buttons["auryn.search"], in: app)
        let query = app.textFields.firstMatch
        XCTAssertTrue(query.waitForExistence(timeout: 8))
        query.tap()
        query.typeText("APP\n")
        checkView("Pace",app.buttons["research.views"])
        let details = app.buttons["research.quoteDetails"].firstMatch
        checkView("Collapsed", details)
        XCTAssertFalse(app.buttons["research.range"].exists)
        tap(details, in: app)
        checkView("Expanded", details)
        find(app.descendants(matching: .any)["pace.dashboard"].firstMatch, in: app)
        tap(app.buttons["research.views"],in:app)
        tap(app.buttons["menu.News"],in:app)
        checkView("News",app.buttons["research.views"])
        checkView("Collapsed", details)
        XCTAssertFalse(app.buttons["research.range"].exists)
        XCTAssertTrue(app.staticTexts["research.price"].firstMatch.isHittable)
        // Compact phones keep their root tabs even on a pushed company.
        // On a tablet the adaptive sidebar can replace those buttons.
        if min(app.frame.width, app.frame.height) < 600 {
            let watchlist = app.tabBars.buttons["Watchlist"].firstMatch
            XCTAssertTrue(watchlist.waitForExistence(timeout: 6))
            XCTAssertTrue(watchlist.isHittable)
            watchlist.tap()
            XCTAssertTrue(app.buttons["auryn.tools"].firstMatch.waitForExistence(timeout: 8))
            tap(app.tabBars.buttons["Today"].firstMatch, in: app)
            checkView("News", app.buttons["research.views"])
            checkView("Collapsed", details)
        }
        find(app.buttons["news.open.APP"].firstMatch, in: app)
        app.terminate()
    }

    // Store the live, expanded UI in the XCTest result beside the action.
    // These samples are kept separate from the promotional screenshots.
    @MainActor private func recordScreen(_ app: XCUIApplication, _ name: String) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    @MainActor private func checkSegments(_ wide: Bool) {
        let app = launch("Segments", wide)
        defer { app.terminate() }
        let controls = app.descendants(matching: .any)
        // Rows are a single accessibility element in both the grid and
        // stacked layouts. Require the member AND the amount on that row.
        @MainActor func row(_ member: String, _ amount: String) -> XCUIElement {
            let predicate = NSPredicate(format: "label CONTAINS %@ AND label CONTAINS %@", member, amount)
            return controls.matching(predicate).firstMatch
        }
        @MainActor func choose(_ year: String) {
            let menu = controls.matching(NSPredicate(format: "label == %@", "Reporting period")).firstMatch
            tap(menu, in: app)
            let item = controls.matching(NSPredicate(format: "label CONTAINS %@", year)).firstMatch
            tap(item, in: app)
            let expected = NSPredicate(format: "value CONTAINS %@", year)
            let updated = XCTNSPredicateExpectation(predicate: expected, object: menu)
            XCTAssertEqual(XCTWaiter.wait(for: [updated], timeout: 8), .completed, year)
        }
        find(row("United States", "2.83B"), in: app)
        tap(app.buttons["Full values"].firstMatch, in: app)
        find(row("United States", "2,827,248,000"), in: app)
        find(row("Europe, Middle East and Africa", "2,653,469,000"), in: app)
        recordScreen(app, "Segments · full values")
        choose("2024")
        find(row("Australia", "1,912,340,000"), in: app)
        XCTAssertFalse(row("United States", "2,827,248,000").exists)
        tap(app.buttons["Compact values"].firstMatch, in: app)
        find(row("Australia", "1.91B"), in: app)
        choose("2025")
        find(row("United States", "2.83B"), in: app)
        XCTAssertFalse(row("Australia", "1.91B").exists)
    }

    @MainActor private func checkInsiderFilings(_ wide: Bool) {
        let app = launch("InsiderFilings", wide)
        defer { app.terminate() }
        let gift = app.buttons.matching(NSPredicate(format: "label CONTAINS %@ AND label CONTAINS %@", "Jordan Lee", "Gift")).firstMatch
        let purchase = app.buttons.matching(NSPredicate(format: "label CONTAINS %@ AND label CONTAINS %@", "Alex Rivera", "Purchase")).firstMatch
        let total = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ AND label CONTAINS %@", "Reported value", "0")).firstMatch
        find(gift, in: app)
        XCTAssertTrue(gift.label.contains("216,684"))
        XCTAssertFalse(total.exists)
        tap(gift, in: app)
        checkView("Expanded", gift)
        find(total, in: app)
        XCTAssertFalse(app.staticTexts["Field"].exists)
        XCTAssertFalse(app.staticTexts["Measure"].exists)
        recordScreen(app, "Insider gift with zero reported value")
        tap(gift, in: app)
        checkView("Collapsed", gift)
        find(purchase, in: app)
        XCTAssertTrue(purchase.label.contains("750"))
    }

    @MainActor private func checkNestedCompany(_ wide: Bool) {
        let app = launch("NestedCompany", wide)
        defer { app.terminate() }
        let labels = ["Operations", "Regions", "North America", "Headquarters"]
        let city = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "Austin")).firstMatch
        find(app.buttons[labels[0]].firstMatch, in: app)
        XCTAssertFalse(city.exists)
        for label in labels {
            let item = app.buttons[label].firstMatch
            tap(item, in: app)
            checkView("Expanded", item)
        }
        find(city, in: app)
        recordScreen(app, "Company details · four levels open")
        let outer = app.buttons[labels[0]].firstMatch
        tap(outer, in: app)
        checkView("Collapsed", outer)
        let removed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: city)
        XCTAssertEqual(XCTWaiter.wait(for: [removed], timeout: 8), .completed)
        XCTAssertFalse(app.buttons["Regions"].firstMatch.exists)
    }

    @MainActor private func checkIndicatorFamilies(_ wide: Bool) {
        let app = launch("IndicatorTrend", wide)
        defer { app.terminate() }
        for family in ["Risk", "Flow", "Trend"] {
            let choice = app.buttons[family].firstMatch
            tap(choice, in: app)
            let active = NSPredicate { item, _ in (item as? XCUIElement)?.isSelected == true }
            let selected = XCTNSPredicateExpectation(predicate: active, object: choice)
            XCTAssertEqual(XCTWaiter.wait(for: [selected], timeout: 6), .completed, family)
            let heading = family == "Risk" ? "Historical daily loss" : (family == "Flow" ? "Money flow" : "Trend direction")
            reveal(app.staticTexts[heading].firstMatch, in: app, hittable: true)
        }
    }

    @MainActor private func checkPaceVisits(_ wide: Bool) {
        let app = launch("PaceVisits", wide)
        defer { app.terminate() }
        let sample = app.buttons["pace.samples.6"].firstMatch
        find(sample, in: app)
        checkView("Expanded", sample)
        tap(sample, in: app)
        checkView("Collapsed", sample)
        tap(sample, in: app)
        checkView("Expanded", sample)
    }

    @MainActor private func capture(_ wide: Bool) {
        let matrix = wide ? "MATRIX_LANDSCAPE" : "MATRIX_PORTRAIT"
        XCTAssertFalse(matrix.isEmpty)
        let app = launch("Home",wide,matrix:matrix)
        Thread.sleep(forTimeInterval: Double(matrix.split(separator: "|").count) * 1.1) // Avoid snapshot queries while the matrix is rapidly replacing views.
        XCTAssertTrue(app.staticTexts["review.finished"].waitForExistence(timeout: 600))
        app.terminate()
    }

    @MainActor func testPublicEntryPortrait() { checkPublicEntry(false) }
    @MainActor func testPublicEntryLandscape() { checkPublicEntry(true) }
    @MainActor func testPublicSignupPortrait() { checkPublicSignup(false) }
    @MainActor func testPublicSignupLandscape() { checkPublicSignup(true) }
    @MainActor func testResearchPortrait() { checkResearch(false) }
    @MainActor func testResearchLandscape() { checkResearch(true) }
    @MainActor func testScreenPortrait() { checkScreen(false) }
    @MainActor func testScreenLandscape() { checkScreen(true) }
    @MainActor func testRecordPortrait() { checkRecord(false) }
    @MainActor func testRecordLandscape() { checkRecord(true) }
    @MainActor func testToolsPortrait() { checkTools(false) }
    @MainActor func testToolsLandscape() { checkTools(true) }
    @MainActor func testCompanyNewsPortrait() { checkNews(false,"News","APP") }
    @MainActor func testCompanyNewsLandscape() { checkNews(true,"News","APP") }
    @MainActor func testTodayNewsPortrait() { checkNews(false,"Today","MSFT") }
    @MainActor func testTodayNewsLandscape() { checkNews(true,"Today","MSFT") }
    @MainActor func testExternalHeadlinePortrait() { checkExternalHeadline(false) }
    @MainActor func testExternalHeadlineLandscape() { checkExternalHeadline(true) }
    @MainActor func testExposurePortrait() { checkExposure(false) }
    @MainActor func testExposureLandscape() { checkExposure(true) }
    @MainActor func testMembersPortrait() { checkMembers(false) }
    @MainActor func testMembersLandscape() { checkMembers(true) }
    @MainActor func testCasesPortrait() { checkCases(false) }
    @MainActor func testCasesLandscape() { checkCases(true) }
    @MainActor func testSearchPortrait() { checkSearch(false) }
    @MainActor func testSearchLandscape() { checkSearch(true) }
    @MainActor func testSegmentsPortrait() { checkSegments(false) }
    @MainActor func testSegmentsLandscape() { checkSegments(true) }
    @MainActor func testInsiderFilingsPortrait() { checkInsiderFilings(false) }
    @MainActor func testInsiderFilingsLandscape() { checkInsiderFilings(true) }
    @MainActor func testNestedCompanyPortrait() { checkNestedCompany(false) }
    @MainActor func testNestedCompanyLandscape() { checkNestedCompany(true) }
    @MainActor func testIndicatorFamiliesPortrait() { checkIndicatorFamilies(false) }
    @MainActor func testIndicatorFamiliesLandscape() { checkIndicatorFamilies(true) }
    @MainActor func testPaceVisitsPortrait() { checkPaceVisits(false) }
    @MainActor func testPaceVisitsLandscape() { checkPaceVisits(true) }
    @MainActor func testVisualsPortrait() { capture(false) }
    @MainActor func testVisualsLandscape() { capture(true) }
}
