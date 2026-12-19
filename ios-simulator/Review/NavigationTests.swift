// Fixture-only UI tests. Each transition is allowed exactly one tap.
import XCTest

final class NavigationTests: XCTestCase {
    @MainActor private func launch(_ page: String, _ wide: Bool) -> XCUIApplication {
        let app = XCUIApplication()
        continueAfterFailure = false
        app.launchEnvironment["AURYN_REVIEW"] = page
        app.launchEnvironment["AURYN_WIDE"] = wide ? "1" : "0"
        app.launchEnvironment["AURYN_TAPS"] = "1"
        XCUIDevice.shared.orientation = wide ? .landscapeRight : .portrait
        app.launch()
        let orientation = NSPredicate { object, _ in
            guard let element = object as? XCUIElement else { return false }
            let size = element.frame.size
            return min(size.width,size.height) > 0 && (size.width > size.height) == wide
        }
        let ready = XCTNSPredicateExpectation(predicate: orientation, object: app)
        XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 12), .completed, page)
        return app
    }
    @MainActor private func tap(_ item: XCUIElement, in app: XCUIApplication) {
        for _ in 0..<5 {
            if item.waitForExistence(timeout: 1.5) && item.isHittable { break }
            if item.exists && item.frame.midY < app.frame.minY + 64 {
                app.swipeDown(velocity: .slow)
            } else {
                app.swipeUp(velocity: .slow)
            }
        }
        XCTAssertTrue(item.isHittable, item.description)
        item.tap()
    }
    @MainActor private func find(_ item: XCUIElement, in app: XCUIApplication) {
        for _ in 0..<4 {
            if item.waitForExistence(timeout: 2) { return }
            app.swipeUp(velocity: .slow)
        }
        XCTAssertTrue(item.waitForExistence(timeout: 2), item.description)
    }
    @MainActor private func checkView(_ name:String, _ button: XCUIElement) {
        let value = NSPredicate(format:"value == %@",name)
        let update = XCTNSPredicateExpectation(predicate:value,object:button)
        XCTAssertEqual(XCTWaiter.wait(for:[update],timeout:6),.completed,name)
    }
    @MainActor private func check(_ wide: Bool) {
        var app = launch("Research",wide)
        tap(app.buttons["pace.APP"],in:app)
        find(app.descendants(matching:.any)["pace.dashboard"], in: app)
        let picker = app.buttons["research.views"]
        checkView("Pace",picker)
        tap(app.buttons["lens.Atlas"],in:app)
        checkView("Atlas",picker)
        tap(app.buttons["lens.Pace"],in:app)
        find(app.descendants(matching:.any)["pace.dashboard"], in: app)
        tap(picker,in:app)
        tap(app.buttons["menu.Options"],in:app)
        find(app.buttons["options.loaded"], in: app)
        checkView("Options",picker)
        app.terminate()

        app = launch("Screener",wide)
        tap(app.buttons["preset.Quote price"],in:app)
        find(app.staticTexts["screen.matches"], in: app)
        app.terminate()

        app = launch("Portfolio",wide)
        tap(app.buttons["portfolio.Transactions"],in:app)
        XCTAssertTrue(app.buttons["Record transaction"].waitForExistence(timeout: 7))
        app.terminate()

        app = launch("Today",wide)
        tap(app.buttons["auryn.tools"],in:app)
        tap(app.buttons["tool/discover|"],in:app)
        XCTAssertTrue(app.navigationBars["Market radar"].waitForExistence(timeout: 8))
        tap(app.buttons["Done"],in:app)
        XCTAssertTrue(app.buttons["auryn.tools"].waitForExistence(timeout: 6))
        tap(app.buttons["shortcut/discover"],in:app)
        XCTAssertTrue(app.navigationBars["Market radar"].waitForExistence(timeout: 8))
        app.terminate()

        app = launch("News",wide)
        tap(app.descendants(matching:.any)["news.headline.APP"],in:app)
        find(app.descendants(matching:.any)["news.reader"],in:app)
        find(app.descendants(matching:.any)["news.summary"],in:app)
        app.terminate()

        app = launch("Home",wide)
        tap(app.buttons["welcome.exposure"],in:app)
        tap(app.buttons["exposure.example"],in:app)
        find(app.descendants(matching:.any)["exposure.summary"],in:app)
        app.terminate()

        app = launch("Account",wide)
        tap(app.buttons["module/owner"],in:app)
        XCTAssertTrue(app.buttons["Refresh members"].waitForExistence(timeout: 6))
        app.terminate()
    }
    @MainActor func testOneTapPortrait() { check(false) }
    @MainActor func testOneTapLandscape() { check(true) }
}
