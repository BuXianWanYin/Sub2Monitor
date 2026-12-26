import Foundation
#if os(iOS) && canImport(ActivityKit)
import ActivityKit
#endif

// Compiled into both targets. Only the typed projection, never the incoming
// bridge dictionary, is encoded into the App Group file.
struct WidgetStats: Codable, Sendable {
    let id: String?
    var name: String?
    let color: String?
    let online: Int
    let total: Int
    let at: Int64?
    let minutes: Int
    let users, available, need, rpm, tpm: Double?
    var today: Double?
    var lifetime: Double? = nil  // Currency, not the total number of monitored sites.
    var tokens: Double?
    let cpu, ram, sla, ttft: Double?
    let points: [Int]
    let codes: [Int]?
    let values, limits: [Int?]?
    let coverage: [Int]?
    let e429, e529: Int?
    var errorOnline: Int? = nil  // Older snapshots use online as the denominator.

    var sampledAt: Date? {
        at.map { Date(timeIntervalSince1970: Double($0) / 1000) }
    }

    fileprivate func valid(now: Date) -> Bool {
        guard online >= 0, online <= total, total <= 9999,
              [5, 15, 30, 60].contains(minutes),
              points.count <= 72, points.allSatisfy({ $0 >= 0 }),
              [cpu, ram, sla].compactMap({ $0 }).allSatisfy({ (0...100).contains($0) }),
              [users, available, need, rpm, tpm, today, lifetime, tokens, ttft]
                .compactMap({ $0 }).allSatisfy({ $0.isFinite && $0 >= 0 }),
              (codes?.count ?? 0) <= 12, (values?.count ?? 0) <= 12,
              (limits?.count ?? 0) <= 12, (coverage?.count ?? 0) <= 12 else { return false }
        if online == 0 {
            return at == nil && points.isEmpty &&
                [users, available, need, rpm, tpm, today, lifetime, tokens, cpu, ram, sla, ttft].allSatisfy { $0 == nil }
        }
        guard let stamp = sampledAt else { return false }
        return stamp.timeIntervalSince1970 > 0 && stamp.timeIntervalSince(now) <= 5
    }
}

struct WidgetData: Codable, Sendable {
    static let kind = "Sub2MonitorWidget"
    static let freshness: TimeInterval = 180
    static var fileURL: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.app.sub2monitor.mobile")?
            .appendingPathComponent("widget-v1.json")
    }

    let summary: WidgetStats
    private(set) var sites: [WidgetStats]

    // The summary fields are flat at the root, exactly as on Android.
    private enum CodingKeys: String, CodingKey { case sites }

    init(summary: WidgetStats, sites: [WidgetStats]) {
        self.summary = summary
        self.sites = sites
    }

    init(from decoder: Decoder) throws {
        summary = try WidgetStats(from: decoder)
        sites = try decoder.container(keyedBy: CodingKeys.self).decode([WidgetStats].self, forKey: .sites)
    }

    func encode(to encoder: Encoder) throws {
        try summary.encode(to: encoder)
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(sites, forKey: .sites)
    }

    static func decode(_ data: Data, now: Date = .now) -> WidgetData? {
        guard data.count <= 256 * 1024,
              var result = try? JSONDecoder().decode(Self.self, from: data),
              result.summary.online > 0, result.summary.id == nil,
              result.summary.name == nil, result.summary.color == nil,
              result.summary.valid(now: now), result.sites.count <= 64 else { return nil }
        var seen = Set<String>()
        for index in result.sites.indices {
            let site = result.sites[index]
            guard site.total == 1, site.minutes == result.summary.minutes, site.valid(now: now),
                  let id = site.id, id.utf8.count == 32,
                  id.allSatisfy({ $0.isASCII && $0.isHexDigit && !$0.isUppercase }),
                  seen.insert(id).inserted,
                  let color = site.color, color.utf8.count == 7, color.first == "#",
                  color.dropFirst().allSatisfy({ $0.isASCII && $0.isHexDigit }) else { return nil }
            let name = site.name?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            let sensitive = #"(?i)[@:/\\?=&\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]|\w+\.[a-z]{2,}\b|\d{8,}|^bearer\b|adm_sc_|^sk[-_]|api[_-]?key"#
            if name.isEmpty || name.utf16.count > 24 || name.range(of: sensitive, options: .regularExpression) != nil {
                result.sites[index].name = "站点 \(index + 1)"
            } else {
                result.sites[index].name = name
            }
        }
        return result
    }

    static func read() -> WidgetData? {
        #if os(iOS)
        if #available(iOS 17, *), WidgetLocalRefresh.suspended { return nil }
        #endif
        guard let url = fileURL, let bytes = try? Data(contentsOf: url) else { return nil }
        return decode(bytes)
    }
}

// Live Activities are public even when the device is locked. Keep both the
// static attributes and the dynamic payload independent of the App Group file.
struct MonitorActivityAttributes: Codable, Sendable {
    struct ContentState: Codable, Hashable, Sendable {
        let sampledAt: Date?
        let online, total: Int
        let users, available: Double?
        let minutes: Int
        let points: [Int]

        // The host checks freshness. A missing sample or a single-site record
        // must not preserve the previous readings on the Lock Screen.
        init(_ summary: WidgetStats?) {
            let aggregate: WidgetStats? = summary.flatMap { stats in
                stats.id == nil && stats.name == nil && stats.online > 0 && stats.sampledAt != nil ? stats : nil
            }
            sampledAt = aggregate?.sampledAt
            online = aggregate?.online ?? 0
            total = aggregate?.total ?? 0
            users = aggregate?.users
            available = aggregate?.available
            minutes = aggregate?.minutes ?? 0
            points = aggregate?.points ?? []
        }
    }
}

// The macOS model check also exercises the projection without linking ActivityKit.
#if os(iOS) && canImport(ActivityKit)
@available(iOS 17.0, *)
extension MonitorActivityAttributes: ActivityAttributes {}
#endif

// Also exercised by the macOS host checks. A partial outage must not turn
// an all-sites widget into a seemingly healthy single-site view.
enum WidgetPresentation {
    // Reuse only immutable styles, never a reading or a rendered amount.
    static let whole = FloatingPointFormatStyle<Double>().precision(.fractionLength(0))
    static let fraction = FloatingPointFormatStyle<Double>().precision(.fractionLength(0...2))
    private static let cents = FloatingPointFormatStyle<Double>().precision(.fractionLength(2))

    static func amount(_ value: Double?, precise: Bool) -> String {
        guard let value else { return "—" }
        return "$" + value.formatted(precise || value < 1_000 ? cents : whole)
    }

    // A missing configured station must never broaden a tap to every station.
    static func refreshID(_ selection: String?) -> String? {
        selection == "all" ? nil : selection
    }

    // Project each row using its own clock, not the (possibly older) aggregate.
    // Remove private data before WidgetKit archives the entry for rendering.
    static func projected(_ row: WidgetStats, hideAmounts: Bool, at date: Date) -> WidgetStats {
        var result = row
        let sameDay = row.sampledAt.map { WidgetReading.day($0) == WidgetReading.day(date) } ?? false
        let fresh = row.sampledAt.map { (-5.0..<WidgetData.freshness).contains(date.timeIntervalSince($0)) } ?? false
        if hideAmounts || !fresh || !sameDay {
            result.today = nil
            result.lifetime = nil
        }
        if !sameDay { result.tokens = nil }
        return result
    }

    static func transitions(after now: Date, visible: [WidgetStats], noteEnd: Date?) -> [Date] {
        var dates = Set<Date>()
        if let noteEnd, noteEnd > now { dates.insert(noteEnd) }
        for row in visible {
            guard let time = row.sampledAt else { continue }
            let expiry = time.addingTimeInterval(WidgetData.freshness)
            if expiry > now { dates.insert(expiry) }
            // Today and token labels must roll over at UTC+8, not at device midnight.
            let midnight = Date(timeIntervalSince1970: Double(WidgetReading.day(time) + 1) * 86400 - 28800)
            if midnight > now && midnight.timeIntervalSince(now) <= 900 { dates.insert(midnight) }
        }
        return dates.sorted()
    }

    static func loneSite(summary: WidgetStats, rows: [WidgetStats]) -> WidgetStats? {
        guard summary.id == nil, summary.total == 1, summary.online == 1,
              rows.count == 1, let only = rows.first, only.online == 1 else { return nil }
        return only
    }

    enum LargeLayout { case single, double, stacked }

    static func largeLayout(summary: WidgetStats, rows: [WidgetStats]) -> LargeLayout {
        if summary.id != nil || loneSite(summary: summary, rows: rows) != nil { return .single }
        if summary.total == 2 && rows.count == 2 { return .double }
        return .stacked
    }

    static func latency(_ milliseconds: Double?) -> String {
        guard let value = milliseconds, value.isFinite, value >= 0 else { return "—" }
        if value < 1_000 { return "\(Int(value))ms" }
        let seconds = value / 1_000
        if seconds >= 1_000 { return "999+s" }
        let digits = seconds >= 100 ? 1 : 2
        return seconds.formatted(.number.locale(Locale(identifier: "en_US_POSIX"))
            .grouping(.never).precision(.fractionLength(0...digits))) + "s"
    }
}

// Widget links carry a random local identifier, never a site name or endpoint.
// The dashboard still checks the current roster and authorization before opening.
enum WidgetSiteRoute {
    private static let prefix = "sub2monitor://site/"
    private static func valid(_ value: String) -> Bool {
        value.utf8.count == 32 && value.utf8.allSatisfy {
            (48...57).contains($0) || (97...102).contains($0)
        }
    }
    static func destination(_ id: String?) -> URL? {
        guard let id, valid(id) else { return nil }
        return URL(string: prefix + id)
    }
    static func siteID(_ url: URL) -> String? {
        let raw = url.absoluteString
        guard raw.hasPrefix(prefix) else { return nil }
        let id = String(raw.dropFirst(prefix.count))
        return valid(id) ? id : nil
    }
}

// The same fixed, read-only projection as the mobile dashboard. Tested by
// the macOS model checks without access to a device, Keychain or network.
import CoreFoundation

enum WidgetReading {
    typealias Object = [String: Any]
    static let maxSafe = 9_007_199_254_740_991.0

    static func number(_ item: Any?, max: Double = maxSafe) -> Double? {
        guard let n = item as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID(),
              n.doubleValue.isFinite, n.doubleValue >= 0, n.doubleValue <= max else { return nil }
        return n.doubleValue
    }

    static func count(_ item: Any?) -> Int? {
        guard let n = number(item) else { return nil }
        return Int(exactly: n)
    }

    static func flag(_ item: Any?) -> Bool? {
        guard let n = item as? NSNumber, CFGetTypeID(n) == CFBooleanGetTypeID() else { return nil }
        return n.boolValue
    }

    private static func money(_ item: Any?) -> Double? {
        if let s = item as? String, s.range(of: #"^[0-9]+(?:\.[0-9]+)?$"#, options: .regularExpression) != nil,
           let d = Double(s), d <= maxSafe { return d }
        return number(item)
    }

    static func sumMap(_ raw: Any?, field: String, bool: Bool = false) -> Double? {
        guard let rows = raw as? Object else { return nil }
        var total = 0.0
        for value in rows.values {
            guard let row = value as? Object else { return nil }
            if bool {
                guard let enabled = flag(row[field]) else { return nil }
                if enabled { total += 1 }
            } else {
                guard let n = count(row[field]) else { return nil }
                total += Double(n)
            }
            if total > maxSafe { return nil }
        }
        return total
    }

    static func available(_ data: Object?) -> Double? {
        guard let data, flag(data["enabled"]) == true else { return nil }
        if let rows = data["account"] as? Object, !rows.isEmpty || !(data["platform"] is Object) {
            return sumMap(rows, field: "is_available", bool: true)
        }
        return sumMap(data["platform"], field: "available_count")
    }

    static func day(_ time: Date) -> Int { Int(floor((time.timeIntervalSince1970 + 28800) / 86400)) }

    static func freshStats(_ stats: Object, start: Date, now: Date) -> Bool {
        guard flag(stats["stats_stale"]) != true, day(start) == day(now) else { return false }
        guard let raw = stats["stats_updated_at"], !(raw is NSNull) else { return true }
        let stamp = String(describing: raw)
        var time: Date?
        if (stamp.count == 10 || stamp.count == 13), let sec = Int64(stamp) {
            time = Date(timeIntervalSince1970: Double(sec) / (stamp.count == 10 ? 1 : 1000))
        } else {
            let formatter = ISO8601DateFormatter()
            formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            time = formatter.date(from: stamp) ?? ISO8601DateFormatter().date(from: stamp)
        }
        guard let time else { return false }
        let age = now.timeIntervalSince(time)
        return age >= -5 && age < WidgetData.freshness && day(time) == day(now)
    }

    // Matches src/core/group-cost.mjs priceSnapshot: discount only that group's
    // actual debits, rebuilding today's spend from a complete group response.
    static func price(_ stats: Object, groups: Any?, group: Int?, factor: Double?) -> (Double, Double)? {
        guard let today = number(stats["today_actual_cost"]),
              let total = number(stats["total_actual_cost"]), today <= total else { return nil }
        if group == nil && factor == nil { return (today, total) }
        guard let group, let factor, group > 0, factor > 0, factor <= 1 else { return nil }
        let envelope = groups as? Object
        guard let rows = (envelope?["groups"] ?? groups) as? [Object], !rows.isEmpty,
              flag(envelope?["has_more"]) != true else { return nil }
        if let n = envelope?["total"], !(n is NSNull), money(n) != Double(rows.count) { return nil }
        var seen = Set<Int>()
        var target: (Double, Double)?
        var other = 0.0, correction = 0.0
        for row in rows {
            let raw = row["group_id"]
            let id = raw is NSNull ? 0 : money(raw).flatMap { Int(exactly: $0) }
            guard let id, seen.insert(id).inserted, let a = money(row["today_cost"]),
                  let b = money(row["total_cost"]), a <= b else { return nil }
            if id == group { target = (a, b) }
            else {
                let delta = a - correction
                let next = other + delta
                correction = (next - other) - delta
                other = next
            }
        }
        guard let (a, b) = target else { return nil }
        let prior = total - today, past = b - a
        guard other + a + 0.000001 >= today, past <= prior + 0.000001,
              prior + other + a <= maxSafe else { return nil }
        let adjusted = other + a * factor
        return (adjusted, adjusted + max(0, prior - past) + past * factor)
    }

    static func points(_ before: WidgetStats, users: Double, at stamp: Int64) -> [Int] {
        guard let n = Int(exactly: users) else { return [] }
        guard let at = before.at, at < stamp, stamp - at <= Int64(before.minutes) * 60000 else { return [n] }
        return Array(before.points.suffix(71)) + [n]
    }

    // One scope per unique station, not per parent. Shared capacity contributes once.
    struct Scope: Codable, Sendable, Equatable {
        let includeTraffic: Bool
        let includeCapacity: Bool
        let includeBilling: Bool
    }

    // No scopes means a legacy roster. In a grouped roster unknown ids never bill.
    static func scoped(_ snapshot: WidgetData, scopes: [String: Scope]?) -> WidgetData {
        guard let scopes else { return snapshot }
        let rows = snapshot.sites.map { row -> WidgetStats in
            guard scopes[row.id ?? ""]?.includeBilling != true else { return row }
            var clean = row
            clean.today = nil
            clean.lifetime = nil
            return clean
        }
        var summary = snapshot.summary
        if !scopes.values.contains(where: { $0.includeBilling }) {
            summary.today = nil
            summary.lifetime = nil
        }
        return WidgetData(summary: summary, sites: rows)
    }

    // A partial refresh never upgrades the timestamp on unrefreshed rows.
    // Keep the aggregate from the same cohort only; do not mix old and new counters.
    static func merge(_ previous: WidgetData, updates: [String: WidgetStats],
                      scopes: [String: Scope]? = nil) -> WidgetData {
        let incoming = previous.sites.map { updates[$0.id ?? ""] ?? $0 }
        let safe = scoped(WidgetData(summary: previous.summary, sites: incoming), scopes: scopes)
        let rows = safe.sites
        let loaded = rows.filter { updates[$0.id ?? ""] != nil }
        let old = safe.summary
        guard !loaded.isEmpty, loaded.count == old.total, let stamp = loaded.compactMap(\.at).min() else {
            return WidgetData(summary: old, sites: rows)
        }
        func sources(_ flag: KeyPath<Scope, Bool>) -> [WidgetStats] {
            guard let scopes else { return loaded }
            return loaded.filter { row in
                guard let id = row.id, let scope = scopes[id] else { return false }
                return scope[keyPath: flag]
            }
        }
        // Reuse cohorts for this snapshot only. A missing reading still invalidates its sum.
        let traffic = sources(\.includeTraffic)
        let capacity = sources(\.includeCapacity)
        let billing = sources(\.includeBilling)
        func sum(_ eligible: [WidgetStats], _ key: KeyPath<WidgetStats, Double?>) -> Double? {
            guard !eligible.isEmpty else { return nil }
            var result = 0.0
            for row in eligible {
                guard let value = row[keyPath: key] else { return nil }
                result += value
            }
            return result.isFinite ? result : nil
        }
        let users = sum(traffic, \.users)
        let line = users.map { points(old, users: $0, at: stamp) } ?? []
        let codes = old.codes ?? [429, 529]
        var coverage: [Int] = []
        let values: [Int?] = codes.map { code in
            let readings: [Int] = traffic.compactMap { row in
                guard let i = row.codes?.firstIndex(of: code), let counts = row.values,
                      i < counts.count, let n = counts[i], n >= 0 else { return nil }
                return n
            }
            coverage.append(readings.count)
            guard !traffic.isEmpty, readings.count == traffic.count else { return nil }
            var total = 0
            for n in readings {
                guard n <= Int.max - total else { return nil }
                total += n
            }
            return total
        }
        func error(_ code: Int) -> Int? { codes.firstIndex(of: code).flatMap { values[$0] } }
        let summary = WidgetStats(id: nil, name: nil, color: nil, online: loaded.count, total: old.total,
            at: stamp, minutes: old.minutes, users: users,
            available: sum(capacity, \.available), need: sum(traffic, \.need),
            rpm: sum(traffic, \.rpm), tpm: sum(traffic, \.tpm), today: sum(billing, \.today),
            lifetime: sum(billing, \.lifetime), tokens: sum(traffic, \.tokens),
            cpu: nil, ram: nil, sla: nil, ttft: nil, points: line, codes: codes, values: values, limits: old.limits,
            coverage: coverage, e429: error(429), e529: error(529), errorOnline: traffic.count)
        return WidgetData(summary: summary, sites: rows)
    }
}

#if os(iOS)
import Security
import CryptoKit
import Darwin

// Local refresh is opt-in. The App Group file contains no origin or credential.
// A dedicated shared Keychain namespace stores only the user-entered read grant;
// no reads of the app's own private Keychain, session store or login state.
@available(iOS 17, *)
enum WidgetLocalRefresh {
    enum Failure: Error { case unavailable, invalid, denied, busy }
    private static let accessGroup = "group.app.sub2monitor.mobile"
    private struct Site: Codable, Equatable, Sendable {
        let id: String
        let originHash: String
        let per: Int
        let billingGroup: Int?
        let billingFactor: Double?
        let scope: WidgetReading.Scope?
    }
    private struct Input: Decodable {
        let id: String
        let url: String
        let per: Int
        let billingGroup: Int?
        let billingFactor: Double?
        let includeTraffic: Bool?
        let includeCapacity: Bool?
        let includeBilling: Bool?

        func validatedScope() throws -> WidgetReading.Scope? {
            if includeTraffic == nil && includeCapacity == nil && includeBilling == nil { return nil }
            guard let includeTraffic, let includeCapacity, let includeBilling,
                  !includeBilling || includeTraffic else { throw Failure.invalid }
            return .init(includeTraffic: includeTraffic, includeCapacity: includeCapacity, includeBilling: includeBilling)
        }
    }
    private struct Settings: Decodable { let sites: [Input]?; let showAmounts: Bool?; let suspend: Bool? }
    private struct Grant: Codable, Sendable { let url: String; let key: String }
    private struct Tick: Codable { let id: String; let at: Int64; let v: Int }
    private struct State: Codable {
        var revision = UUID()
        var sites = [Site]()
        var ids = Set<String>()
        var showAmounts = false
        var suspended = false
        var attempted: Date?
        var message: String?
        var messageAt: Date?
        var messageSite: String?
        var ticks = [Tick]()

        var scopes: [String: WidgetReading.Scope]? {
            var result: [String: WidgetReading.Scope] = [:]
            for site in sites { result[site.id] = site.scope }
            return result.isEmpty ? nil : result
        }

        mutating func note(_ text: String?, site: String? = nil) {
            message = text
            messageAt = text == nil ? nil : Date()
            messageSite = text == nil ? nil : site
        }
        mutating func invalidate() {
            revision = UUID()
            attempted = nil
            note(nil)
        }
    }

    private static var stateURL: URL? {
        WidgetData.fileURL?.deletingLastPathComponent().appendingPathComponent("widget-access-v1.json")
    }
    private static func load() throws -> State {
        guard let url = stateURL else { throw Failure.unavailable }
        do { return try JSONDecoder().decode(State.self, from: Data(contentsOf: url)) }
        catch let e as CocoaError where e.code == .fileReadNoSuchFile { return State() }
    }
    private static func write<T: Encodable>(_ object: T, to url: URL?) throws {
        guard var dest = url else { throw Failure.unavailable }
        let raw = try JSONEncoder().encode(object)
        guard raw.count <= 256 * 1024 else { throw Failure.invalid }
        try raw.write(to: dest, options: [.atomic, .completeFileProtection])
        var attrs = URLResourceValues()
        attrs.isExcludedFromBackup = true
        try dest.setResourceValues(attrs)
    }

    // Keep filesystem critical sections short. Never hold across a URL request.
    private static func locked<T>(_ body: () throws -> T) throws -> T {
        guard let path = stateURL?.appendingPathExtension("lock").path else { throw Failure.unavailable }
        for _ in 0..<25 {
            let fd = open(path, O_CREAT | O_RDWR | O_CLOEXEC | O_NOFOLLOW | O_EXLOCK | O_NONBLOCK, 0o600)
            if fd >= 0 {
                defer { close(fd) }
                return try body()
            }
            guard errno == EWOULDBLOCK || errno == EAGAIN || errno == EINTR else { throw Failure.unavailable }
            usleep(4000)
        }
        throw Failure.busy
    }

    struct Display {
        let amounts: Bool
        let message: String?
        let target: String?
        let end: Date?
        var billable: Set<String>? = nil

        func note(for id: String?, at time: Date) -> String? {
            guard id == target, let end, time < end else { return nil }
            return message
        }
    }

    static var display: Display {
        guard let state = try? load(), !state.suspended else {
            return Display(amounts: false, message: nil, target: nil, end: nil)
        }
        return Display(amounts: state.showAmounts, message: state.message, target: state.messageSite,
                       end: state.messageAt?.addingTimeInterval(90),
                       billable: state.scopes.map { Set($0.filter { $0.value.includeBilling }.keys) })
    }
    static var suspended: Bool { (try? load().suspended) != false }
    static var authorizedIDs: Set<String> {
        guard let state = try? load(), !state.suspended else { return [] }
        return state.ids
    }
    static var showsAmounts: Bool { (try? load().showAmounts) == true }

    static func samples() -> [[String: Any]] {
        guard let state = try? load(), !state.suspended else { return [] }
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        return state.ticks.compactMap { tick -> [String: Any]? in
            guard state.ids.contains(tick.id), tick.at >= now - 3_600_000, tick.at <= now else { return nil }
            return ["id": tick.id, "at": tick.at, "v": tick.v]
        }
    }

    private static func hash(_ url: String) throws -> String {
        guard url.utf8.count <= 512, url.hasPrefix("https://"),
              url.range(of: #"^https://[a-zA-Z0-9.\-\[\]:]+$"#, options: .regularExpression) != nil,
              let c = URLComponents(string: url), c.scheme == "https", let host = c.host, !host.isEmpty,
              c.user == nil, c.password == nil, c.path.isEmpty, c.query == nil, c.fragment == nil,
              !url.hasSuffix(":"), c.url?.absoluteString == url, (1...65535).contains(c.port ?? 443) else {
            throw Failure.invalid
        }
        return Data(SHA256.hash(data: Data(url.utf8))).base64EncodedString()
    }

    private static func valid(_ key: String) -> Bool {
        (15...512).contains(key.utf8.count) && key.hasPrefix("adm_sc_") &&
            key.utf8.allSatisfy { (65...90).contains($0) || (97...122).contains($0) ||
                (48...57).contains($0) || [45,46,95,126].contains($0) }
    }
    private static func item(_ site: Site) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrAccessGroup as String: accessGroup,
         kSecAttrService as String: "app.sub2monitor.widget.read.v1", kSecAttrAccount as String: site.id,
         kSecAttrSynchronizable as String: false]
    }
    private static func remove(_ site: Site) throws {
        let result = SecItemDelete(item(site) as CFDictionary)
        guard result == errSecSuccess || result == errSecItemNotFound else { throw Failure.unavailable }
    }
    private static func grant(_ site: Site) throws -> Grant {
        var query = item(site)
        query[kSecReturnData as String] = true
        var value: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &value) == errSecSuccess,
              let data = value as? Data else { throw Failure.unavailable }
        let g = try JSONDecoder().decode(Grant.self, from: data)
        guard try hash(g.url) == site.originHash, valid(g.key) else { throw Failure.invalid }
        return g
    }

    // Called by the host before publication. Never auto-enrol an existing site.
    static func sync(_ data: Data) throws -> (ids: [String], changed: Bool) {
        let config = try JSONDecoder().decode(Settings.self, from: data)
        if config.suspend == true {
            return try locked {
                var state = try load()
                state.suspended = true
                state.showAmounts = false
                state.invalidate()
                state.ticks.removeAll()
                try write(state, to: stateURL)
                try clearSnapshot()
                return ([], true)
            }
        }
        guard let sites = config.sites, let amounts = config.showAmounts, sites.count <= 64,
              Set(sites.map(\.id)).count == sites.count else { throw Failure.invalid }
        let next = try sites.map { input -> Site in
            guard WidgetSiteRoute.destination(input.id) != nil, (1...9999).contains(input.per),
                  (input.billingGroup == nil) == (input.billingFactor == nil),
                  (input.billingGroup ?? 1) > 0, (input.billingFactor ?? 1) > 0,
                  (input.billingFactor ?? 1) <= 1 else { throw Failure.invalid }
            return Site(id: input.id, originHash: try hash(input.url), per: input.per,
                        billingGroup: input.billingGroup, billingFactor: input.billingFactor,
                        scope: try input.validatedScope())
        }.sorted { $0.id < $1.id }
        guard next.allSatisfy({ $0.scope != nil }) || next.allSatisfy({ $0.scope == nil }) else {
            throw Failure.invalid
        }
        return try locked {
            var state = try load()
            let show = amounts && !next.isEmpty
            let changed = state.suspended || state.sites != next || state.showAmounts != show
            if changed {
                let removed = state.sites.filter { old in
                    !next.contains { $0.id == old.id && $0.originHash == old.originHash }
                }
                let oldIDs = state.ids
                // A resumed session must start from its own new snapshot.
                // Never reuse costs or trends from a different cohort. Keep grants
                // if only grouping changed; identity and origin are unchanged.
                if state.suspended || state.sites != next { try clearSnapshot() }
                state.suspended = false
                state.invalidate()
                state.ids.subtract(removed.map(\.id))
                let retained = state.ids
                state.ticks.removeAll { !retained.contains($0.id) }
                state.sites = next
                state.showAmounts = show
                try write(state, to: stateURL)
                for site in removed where oldIDs.contains(site.id) { try remove(site) }
                if !show, let snapshot = WidgetData.read() {
                    try write(redact(snapshot), to: WidgetData.fileURL)
                }
            }
            return (state.ids.sorted(), changed)
        }
    }

    static func setKey(id: String, url: String, key: String) throws -> [String] {
        let origin = try hash(url)
        return try locked {
            var state = try load()
            guard !state.suspended,
                  let site = state.sites.first(where: { $0.id == id && $0.originHash == origin }) else {
                throw Failure.invalid
            }
            if key.isEmpty {
                try remove(site)
                state.ids.remove(id)
                state.ticks.removeAll { $0.id == id }
            } else {
                guard valid(key), state.ids.contains(id) || state.ids.count < 5 else { throw Failure.invalid }
                let fields: [String: Any] = [
                    kSecValueData as String: try JSONEncoder().encode(Grant(url: url, key: key)),
                    kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
                ]
                var query = item(site)
                var result = SecItemUpdate(query as CFDictionary, fields as CFDictionary)
                if result == errSecItemNotFound {
                    query.merge(fields) { _, new in new }
                    result = SecItemAdd(query as CFDictionary, nil)
                }
                guard result == errSecSuccess else { throw Failure.unavailable }
                state.ids.insert(id)
            }
            state.invalidate()
            try write(state, to: stateURL)
            return state.ids.sorted()
        }
    }

    private static func redact(_ snapshot: WidgetData) -> WidgetData {
        func strip(_ stats: WidgetStats) -> WidgetStats {
            var row = stats
            row.today = nil
            row.lifetime = nil
            return row
        }
        return WidgetData(summary: strip(snapshot.summary), sites: snapshot.sites.map(strip))
    }

    @discardableResult
    private static func clearSnapshot() throws -> Bool {
        guard let url = WidgetData.fileURL else { throw Failure.unavailable }
        do { try FileManager.default.removeItem(at: url); return true }
        catch let e as CocoaError where e.code == .fileNoSuchFile { return false }
    }

    @discardableResult
    static func publish(_ snapshot: WidgetData?) throws -> Bool {
        try locked {
            guard let url = WidgetData.fileURL else { throw Failure.unavailable }
            var state = try load()
            guard !state.suspended else { return false }
            if state.message != nil {
                state.note(nil)
                try write(state, to: stateURL)
            }
            if let snapshot {
                let clean = WidgetReading.scoped(snapshot, scopes: state.scopes)
                try write(state.showAmounts ? clean : redact(clean), to: url)
                return true
            }
            return try clearSnapshot()
        }
    }

    private final class NoRedirect: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
        func urlSession(_ session: URLSession, task: URLSessionTask,
                        willPerformHTTPRedirection response: HTTPURLResponse,
                        newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
            completionHandler(nil)
        }
    }

    private struct Reply: Sendable {
        let body: Data?
        let denied: Bool
        init(_ body: Data? = nil, denied: Bool = false) { self.body = body; self.denied = denied }
        var value: Any? {
            guard let body, let envelope = (try? JSONSerialization.jsonObject(with: body)) as? WidgetReading.Object,
                  WidgetReading.count(envelope["code"]) == 0 else { return nil }
            return envelope["data"]
        }
        var object: WidgetReading.Object? { value as? WidgetReading.Object }
    }

    private struct Client: Sendable {
        let session: URLSession
        let grant: Grant
        let started: Date

        // Only literal GET endpoints in sample() below. Never follow even same-host redirects.
        func get(_ route: String?) async -> Reply {
            guard let route, let url = URL(string: grant.url + "/api/v1/admin/" + route),
                  url.scheme == "https", !Task.isCancelled else { return Reply() }
            let remaining = 7 + started.timeIntervalSinceNow
            guard remaining > 0.1 else { return Reply() }
            var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: remaining)
            request.httpMethod = "GET"
            request.httpShouldHandleCookies = false
            request.setValue("application/json", forHTTPHeaderField: "Accept")
            request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
            request.setValue(grant.key, forHTTPHeaderField: "x-api-key")
            do {
                let (bytes, response) = try await session.bytes(for: request)
                defer { bytes.task.cancel() }
                guard let http = response as? HTTPURLResponse, http.url == url else { return Reply() }
                guard http.statusCode == 200 else { return Reply(denied: [401, 403].contains(http.statusCode)) }
                let cap = 4 * 1024 * 1024
                guard http.expectedContentLength <= Int64(cap) else { return Reply() }
                var data = Data()
                for try await byte in bytes {
                    if data.count % 16384 == 0 && (Task.isCancelled || data.count >= cap || started.timeIntervalSinceNow < -8) {
                        return Reply()
                    }
                    data.append(byte)
                }
                return Reply(data)
            } catch { return Reply() }
        }

        func rangePath(_ minutes: Int) -> String? {
            let route = "ops/dashboard/overview?"
            switch minutes {
            case 15:
                let f = ISO8601DateFormatter()
                f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
                let a = f.string(from: started.addingTimeInterval(-900))
                return route + "start_time=" + a + "&end_time=" + f.string(from: started)
            case 30: return route + "time_range=30m"
            case 60: return route + "time_range=1h"
            default: return nil
            }
        }
    }

    private struct Sample: Sendable {
        var row: WidgetStats?
        var denied = false
        var incomplete = false
    }

    private static func sample(_ site: Site, old: WidgetStats, client: Client, show: Bool) async -> Sample {
        let usersReply = await client.get("ops/user-concurrency")
        guard let counters = usersReply.object, WidgetReading.flag(counters["enabled"]) == true,
              let users = WidgetReading.sumMap(counters["user"], field: "current_in_use") else {
            return Sample(denied: usersReply.denied)
        }
        let stamp = Int64(Date().timeIntervalSince1970 * 1000)
        async let accounts = client.get("ops/account-availability")
        async let stats = client.get("dashboard/stats")
        async let quality = client.get("ops/dashboard/overview?time_range=5m")
        async let range = client.get(client.rangePath(old.minutes))
        async let group = client.get(show && site.billingGroup != nil ? "groups/usage-summary" : nil)
        let (a, s, q, r, g) = await (accounts, stats, quality, range, group)
        let available = WidgetReading.available(a.object)
        let report = s.object ?? [:]
        let good = WidgetReading.freshStats(report, start: client.started, now: .now)
        let prices = show && good ? WidgetReading.price(report, groups: g.value, group: site.billingGroup,
                                                        factor: site.billingFactor) : nil
        let tokens = good ? WidgetReading.count(report["today_tokens"]).map { Double($0) } : nil
        let current = WidgetReading.flag(report["stats_stale"]) != true
        let rpm = current ? WidgetReading.number(report["rpm"])?.rounded() : nil
        let tpm = current ? WidgetReading.number(report["tpm"])?.rounded() : nil
        let metrics = q.object ?? [:]
        let system = metrics["system_metrics"] as? WidgetReading.Object
        let cpu = WidgetReading.number(system?["cpu_usage_percent"], max: 100)
        let ram = WidgetReading.number(system?["memory_usage_percent"], max: 100)
        let ttft = WidgetReading.number((metrics["ttft"] as? WidgetReading.Object)?["avg_ms"])?.rounded()
        let sla = WidgetReading.count(metrics["request_count_sla"]) == 0 ? nil :
            WidgetReading.number(metrics["sla"], max: 1).map { ($0 * 100_000_000).rounded() / 1_000_000 }
        let errors = old.minutes == 5 ? metrics : r.object ?? [:]
        let codes = old.codes ?? [429, 529]
        let values = codes.map { WidgetReading.count(errors["upstream_\($0)_count"]) }
        let row = WidgetStats(id: site.id, name: old.name, color: old.color, online: 1, total: 1, at: stamp,
            minutes: old.minutes, users: users, available: available, need: ceil(users / Double(site.per)),
            rpm: rpm, tpm: tpm, today: prices?.0, lifetime: prices?.1, tokens: tokens,
            cpu: cpu, ram: ram, sla: sla, ttft: ttft, points: WidgetReading.points(old, users: users, at: stamp),
            codes: codes, values: values, limits: old.limits, coverage: values.map { $0 == nil ? 0 : 1 },
            e429: WidgetReading.count(errors["upstream_429_count"]), e529: WidgetReading.count(errors["upstream_529_count"]))
        let partial = available == nil || rpm == nil || tpm == nil || metrics.isEmpty || (show && prices == nil)
        return Sample(row: row, denied: [a,s,q,r,g].contains { $0.denied }, incomplete: partial)
    }

    private struct Plan: Sendable {
        var revision: UUID
        var snapshot: Data
        var original: WidgetData
        var jobs: [(Site, WidgetStats)]
        var show: Bool
    }

    private static func plan(_ selected: String?) throws -> Plan? {
        try locked {
            var state = try load()
            guard !state.suspended else { return nil }
            let previous = WidgetData.fileURL.flatMap { try? Data(contentsOf: $0) }
            guard let previous, let original = WidgetData.decode(previous) else {
                state.note("打开应用同步", site: selected)
                try write(state, to: stateURL)
                return nil
            }
            var jobs = [(Site, WidgetStats)]()
            for site in state.sites where state.ids.contains(site.id) && (selected == nil || selected == site.id) {
                if let row = original.sites.first(where: { $0.id == site.id }) { jobs.append((site, row)) }
            }
            guard !jobs.isEmpty else {
                let current = selected == nil ? original.summary : original.sites.first { $0.id == selected }
                let recent = current?.sampledAt.map { (-5.0..<WidgetData.freshness).contains(-$0.timeIntervalSinceNow) } ?? false
                state.note(recent ? "最近快照" : "打开应用同步", site: selected)
                try write(state, to: stateURL)
                return nil
            }
            if let attempt = state.attempted, (0.0..<8).contains(-attempt.timeIntervalSinceNow) { return nil }
            state.attempted = Date()
            state.revision = UUID()
            state.note(nil)
            try write(state, to: stateURL)
            return Plan(revision: state.revision, snapshot: previous, original: original, jobs: jobs, show: state.showAmounts)
        }
    }

    static func refresh(siteID: String? = nil) async {
        do {
            guard let plan = try Self.plan(siteID == "all" ? nil : siteID) else { return }
            let configuration = URLSessionConfiguration.ephemeral
            configuration.urlCache = nil
            configuration.httpCookieStorage = nil
            configuration.urlCredentialStorage = nil
            configuration.httpShouldSetCookies = false
            configuration.timeoutIntervalForResource = 7
            configuration.timeoutIntervalForRequest = 5
            configuration.waitsForConnectivity = false
            configuration.httpMaximumConnectionsPerHost = 3
            let session = URLSession(configuration: configuration, delegate: NoRedirect(), delegateQueue: nil)
            defer { session.invalidateAndCancel() }
            // A host revocation/suspension replaces the protected settings file.
            // Stop outstanding traffic across processes, then also reject late results.
            guard let stateURL else { return }
            let fd = open(stateURL.path, O_EVTONLY | O_CLOEXEC | O_NOFOLLOW)
            guard fd >= 0 else { return }
            let watch = DispatchSource.makeFileSystemObjectSource(fileDescriptor: fd,
                eventMask: [.rename, .delete, .revoke], queue: .global(qos: .utility))
            watch.setEventHandler { session.invalidateAndCancel() }
            watch.setCancelHandler { close(fd) }
            watch.resume()
            defer { watch.cancel() }
            guard try load().revision == plan.revision else { return }
            let start = Date()
            let samples = await withTaskGroup(of: Sample.self, returning: [Sample].self) { group in
                var result = [Sample]()
                // Share the original request deadline and bound in-flight work.
                for (index, job) in plan.jobs.enumerated() {
                    if index >= 3, let item = await group.next() { result.append(item) }
                    if Task.isCancelled || start.timeIntervalSinceNow <= -7 { break }
                    let (site, old) = job
                    let show = plan.show && (site.scope?.includeBilling ?? true)
                    group.addTask {
                        guard let auth = try? grant(site) else { return Sample(denied: true) }
                        let client = Client(session: session, grant: auth, started: start)
                        return await sample(site, old: old, client: client, show: show)
                    }
                }
                for await item in group { result.append(item) }
                return result
            }
            guard !Task.isCancelled else { return }
            try locked {
                var state = try load()
                guard !state.suspended, state.revision == plan.revision, state.showAmounts == plan.show,
                      let url = WidgetData.fileURL, try Data(contentsOf: url) == plan.snapshot else { return }
                var rows = [String: WidgetStats]()
                for item in samples { if let row = item.row, let id = row.id { rows[id] = row } }
                if !rows.isEmpty {
                    let merged = WidgetReading.merge(plan.original, updates: rows, scopes: state.scopes)
                    try write(plan.show ? merged : redact(merged), to: url)
                    let now = Int64(Date().timeIntervalSince1970 * 1000)
                    state.ticks.removeAll { $0.at < now - 3_600_000 || $0.at > now }
                    for (id, row) in rows {
                        guard let at = row.at, let n = row.users, let v = Int(exactly: n) else { continue }
                        let keep = state.ticks.filter { $0.id == id && $0.at < at }.suffix(71)
                        state.ticks.removeAll { $0.id == id }
                        state.ticks.append(contentsOf: keep)
                        state.ticks.append(Tick(id: id, at: at, v: v))
                    }
                }
                let note: String
                if rows.isEmpty {
                    note = samples.contains { $0.denied } ? "检查只读授权" : "刷新失败"
                } else if rows.count != plan.jobs.count {
                    note = "已刷新 \(rows.count)/\(plan.jobs.count) 站"
                } else if samples.contains(where: { $0.incomplete }) {
                    note = "部分指标缺失"
                } else if siteID == nil && rows.count < plan.original.summary.total {
                    note = "仅更新 \(rows.count) 站"
                } else {
                    note = "刚刚刷新"
                }
                state.note(note, site: WidgetPresentation.refreshID(siteID))
                try write(state, to: stateURL)
            }
        } catch {
            // Neither network nor storage errors may expose an origin or grant.
            // A locked, changed or missing container keeps the current timeline.
        }
    }
}
#endif
