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
    let tokens, cpu, ram, sla, ttft: Double?
    let points: [Int]
    let codes: [Int]?
    let values, limits: [Int?]?
    let coverage: [Int]?
    let e429, e529: Int?

    var sampledAt: Date? {
        at.map { Date(timeIntervalSince1970: Double($0) / 1000) }
    }

    fileprivate func valid(now: Date) -> Bool {
        guard online >= 0, online <= total, total <= 9999,
              [5, 15, 30, 60].contains(minutes),
              points.count <= 72, points.allSatisfy({ $0 >= 0 }),
              [cpu, ram, sla].compactMap({ $0 }).allSatisfy({ (0...100).contains($0) }),
              [users, available, need, rpm, tpm, today, tokens, ttft]
                .compactMap({ $0 }).allSatisfy({ $0.isFinite && $0 >= 0 }),
              (codes?.count ?? 0) <= 12, (values?.count ?? 0) <= 12,
              (limits?.count ?? 0) <= 12, (coverage?.count ?? 0) <= 12 else { return false }
        if online == 0 {
            return at == nil && points.isEmpty &&
                [users, available, need, rpm, tpm, today, tokens, cpu, ram, sla, ttft].allSatisfy { $0 == nil }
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
