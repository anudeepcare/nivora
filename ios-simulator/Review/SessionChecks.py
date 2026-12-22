"""Run isolated session storage checks with python3 Review/SessionChecks.py."""
import shutil
import subprocess
import tempfile
from pathlib import Path

APP = Path(__file__).resolve().parents[1] / "Auryn"


def test_program():
    source = (APP / "Workspace.swift").read_text()
    journal = (APP / "Journal.swift").read_text()
    preferences = journal[journal.index("struct SmartPreferences:"):journal.index("@MainActor\nfinal class AlertDelegate:")]
    start = source.index("final class DeviceSessionStorage:")
    storage = source[start:source.index("\n}", start) + 2]
    recovery = source[source.index("struct RequestFailure:"):source.index("func failureText(")]
    return "\n\n".join((r'''
import Foundation

// Supabase Swift 2.55.9 protocol surface. No SDK, Keychain or account access.
protocol AuthLocalStorage: Sendable {
    func store(key: String, value: Data) throws
    func retrieve(key: String) throws -> Data?
    func remove(key: String) throws
}

// The test process runs inside a disposable directory. Only fixed fixture
// keys are used, allowing a fresh process to see exactly what was persisted.
struct FixtureStorage: AuthLocalStorage {
    func store(key: String, value: Data) throws {
        try value.write(to: URL(fileURLWithPath: key), options: .atomic)
    }
    func retrieve(key: String) throws -> Data? {
        guard FileManager.default.fileExists(atPath: key) else { return nil }
        return try Data(contentsOf: URL(fileURLWithPath: key))
    }
    func remove(key: String) throws {
        if FileManager.default.fileExists(atPath: key) {
            try FileManager.default.removeItem(atPath: key)
        }
    }
}
''', storage, recovery, preferences, r'''
func checkDeliveryPreferences() throws {
    let payload = #"{"settings":{"automatic":true,"email":true,"digest":true,"portfolioDrop":4,"quiet":true,"start":"22:00","end":"07:00","zone":"America/Chicago","preview":false},"capabilities":{"automatic":true,"email":true,"ios":false},"devices":[]}"#
    let decoder = JSONDecoder()
    let encoder = JSONEncoder()
    let previous = try decoder.decode(DeliveryStatus.self, from: Data(payload.utf8))
    var old = previous.settings
    precondition(!old.offersHoldingAlerts && !old.usesHoldingAlerts)
    precondition(previous.allowsPortfolio(hasAccess: true))
    precondition(!previous.allowsPortfolio(hasAccess: false))
    precondition(old.dropPercentage("101", hasAccess: true) == nil)
    precondition(old.dropPercentage("7,5", hasAccess: true) == 7.5)
    precondition(old.dropPercentage("", hasAccess: true) == 0)
    precondition(old.dropPercentage("4", hasAccess: false) == 0)
    old.setAutomatic(false)
    precondition(old.dropPercentage("101", hasAccess: true) == 4)
    precondition(old.dropPercentage("101", hasAccess: false) == 0)
    old.setEmail(false)
    let legacyData = try encoder.encode(old)
    let legacy = try JSONSerialization.jsonObject(with: legacyData) as! [String:Any]
    precondition(legacy["holdingMoves"] == nil && legacy["portfolioBrief"] == nil)
    old.holdingMoves = false
    precondition(!old.offersHoldingAlerts)

    let modern = payload.replacingOccurrences(of: #""preview":false"#, with: #""preview":false,"holdingMoves":false,"portfolioBrief":false"#)
    let state = try decoder.decode(DeliveryStatus.self, from: Data(modern.utf8))
    var settings = state.settings
    precondition(settings.offersHoldingAlerts && !settings.usesHoldingAlerts)
    settings.holdingMoves = true
    settings.portfolioBrief = true
    let roundTrip = try decoder.decode(DeliverySettings.self, from: encoder.encode(settings))
    precondition(roundTrip == settings && !settings.preview)
    precondition(state.portfolioIssue(for: settings, hasAccess: true) == nil)
    precondition(state.portfolioIssue(for: settings, hasAccess: false) != nil)
    for capability in ["portfolio", "automatic", "email"] {
        let caps = DeliveryStatus.Capabilities(automatic: capability != "automatic",
            email: capability != "email", ios: false, portfolio: capability != "portfolio")
        let unavailable = DeliveryStatus(capabilities: caps, settings: settings, devices: [])
        precondition(unavailable.portfolioIssue(for: settings, hasAccess: true) != nil)
        if capability == "portfolio" {
            let entitled = unavailable.allowsPortfolio(hasAccess: true)
            precondition(!entitled)
            precondition(settings.dropPercentage("4", hasAccess: entitled) == 0)
        }
    }
    settings.setEmail(false)
    precondition(settings.holdingMoves == true && settings.portfolioBrief == false)
    precondition(state.portfolioIssue(for: settings, hasAccess: true) == nil)
    settings.portfolioBrief = true
    precondition(state.portfolioIssue(for: settings, hasAccess: true) != nil)
    settings.setAutomatic(false)
    precondition(settings.holdingMoves == false && settings.portfolioBrief == false)
    precondition(settings.digest && settings.portfolioDrop == 4 && settings.quiet)
    precondition(settings.dropPercentage("101", hasAccess: true) == 4)
    settings.setEmail(true)
    settings.setAutomatic(true)
    precondition(!settings.usesHoldingAlerts)
    settings.automatic = false
    settings.holdingMoves = true
    precondition(state.portfolioIssue(for: settings, hasAccess: true) != nil)
}
try checkDeliveryPreferences()
for status in [401, 403, 409, 423, 429, 500, 501, 502, 503, 504] {
    let failure = RequestFailure(code: status)
    precondition(WorkspaceRecovery.retryable(failure) == [502, 503, 504].contains(status))
    precondition(!WorkspaceRecovery.message(failure).isEmpty)
}
for code in [URLError.Code.timedOut, .notConnectedToInternet, .cancelled, .cannotConnectToHost, .networkConnectionLost] {
    let error = URLError(code)
    precondition(WorkspaceRecovery.retryable(error) == [URLError.Code.cannotConnectToHost, .networkConnectionLost].contains(code))
    precondition(!WorkspaceRecovery.message(error).isEmpty)
}
precondition(!WorkspaceRecovery.retryable(CancellationError()))

enum Failure: Error { case cleanup }
func check(_ storage: any AuthLocalStorage, _ key: String, _ expected: Data?) throws {
    let actual = try storage.retrieve(key: key)
    precondition(actual == expected, "Unexpected storage state for \(key)")
}

let key = "sb-fixture-auth-token"
let legacy = "supabase.session"
let verifier = key + "-code-verifier"
let value = Data("fixture".utf8)
let refreshed = Data("renewed".utf8)
let disk = FixtureStorage()
let phase = CommandLine.arguments[1]
let store = DeviceSessionStorage(persisted: disk, remember: phase != "temporary")
switch phase {
case "remember":
    try store.store(key: key, value: value)
    try store.store(key: key, value: refreshed)
    try check(disk, key, refreshed)
case "switch":
    try check(store, key, refreshed)
    do {
        try store.select(remember: false) { throw Failure.cleanup }
        preconditionFailure("Failed cleanup accepted")
    } catch Failure.cleanup {}
    try check(store, key, refreshed)
    try store.select(remember: false) { try disk.remove(key: key) }
    try check(store, key, nil)
    try store.store(key: key, value: value)
    try store.store(key: key, value: refreshed)
    try store.store(key: legacy, value: value)
    try store.store(key: verifier, value: value)
    try check(store, key, refreshed)
    try check(store, legacy, value)
    try check(disk, key, nil)
    try check(disk, legacy, nil)
    try check(disk, verifier, value)
case "temporary":
    try check(store, key, nil)
    try check(store, legacy, nil)
    try check(store, verifier, value)
    try store.remove(key: verifier)
    try check(disk, verifier, nil)
    try store.store(key: key, value: value)
    try store.remove(key: key)
    try check(store, key, nil)
    try store.store(key: key, value: value)
    do {
        try store.select(remember: true) { throw Failure.cleanup }
        preconditionFailure("Failed cleanup enabled persistence")
    } catch Failure.cleanup {}
    try check(store, key, value)
    try check(disk, key, nil)
    try store.select(remember: true) {}
    try check(store, key, nil)
    try store.store(key: key, value: refreshed)
    try check(disk, key, refreshed)
    try store.remove(key: key)
case "signed-out":
    for name in [key, legacy, verifier] { try check(store, name, nil) }
default:
    preconditionFailure("Unknown phase")
}
'''))


if __name__ == "__main__":
    compiler = shutil.which("swiftc")
    if not compiler:
        raise SystemExit("Install a Swift toolchain to run the session checks.")
    with tempfile.TemporaryDirectory() as folder:
        source = Path(folder) / "main.swift"
        source.write_text(test_program())
        subprocess.run([compiler, "main.swift", "-o", "check"], cwd=folder, check=True)
        for stage in ("remember", "switch", "temporary", "signed-out"):
            subprocess.run(["./check", stage], cwd=folder, check=True)
    print("Session storage, cold launch, PKCE, failed cleanup and portfolio delivery preferences passed.")
