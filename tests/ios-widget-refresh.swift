// Concatenate into the macOS model-test main.swift, or copy this file to
// main.swift and compile it with ios/App/Shared/WidgetData.swift. No network.
import Foundation

do {
    typealias R = WidgetReading
    let now = Date(timeIntervalSince1970: 1_800_000_000)
    let raw: R.Object = ["today_actual_cost": 100.0, "total_actual_cost": 400.0]
    let rows: [R.Object] = [
        ["group_id": "17", "today_cost": "20", "total_cost": "120"],
        ["group_id": NSNull(), "today_cost": 80, "total_cost": 280]
    ]
    let price = R.price(raw, groups: rows, group: 17, factor: 0.22)!
    precondition(abs(price.0 - 84.4) < 0.000001 && abs(price.1 - 306.4) < 0.000001)
    precondition(R.price(raw, groups: nil, group: nil, factor: nil)?.1 == 400)
    precondition(R.price(raw, groups: nil, group: 17, factor: 0.22) == nil)
    precondition(R.price(raw, groups: rows + rows, group: 17, factor: 0.22) == nil)
    precondition(R.price(raw, groups: ["groups": rows, "total": 3] as R.Object, group: 17, factor: 0.22) == nil)
    precondition(R.price(raw, groups: ["groups": rows, "has_more": true] as R.Object, group: 17, factor: 0.22) == nil)
    precondition(R.freshStats(["stats_updated_at": 1_799_999_990], start: now, now: now))
    precondition(!R.freshStats(["stats_updated_at": 1_799_999_820], start: now, now: now))
    precondition(!R.freshStats(["stats_stale": true], start: now, now: now))
    precondition(!R.freshStats(raw, start: now.addingTimeInterval(-86400), now: now))
    precondition(R.count(true) == nil && R.flag(1) == nil && R.count(-1) == nil)
    precondition(R.sumMap(["one": ["used": 2], "two": ["used": 3]], field: "used") == 5)
    precondition(R.available(["enabled": true, "platform": ["x": ["available_count": 7]]]) == 7)
    precondition(R.available(["enabled": true, "platform": ["x": ["available_count": 7]],
                              "account": ["A": ["is_available": true], "B": ["is_available": false]]]) == 1)
    let a = String(repeating: "a", count: 32), b = String(repeating: "b", count: 32)
    let time: Int64 = 1_800_000_000_000
    func row(_ id: String?, _ at: Int64, _ users: Double, _ cost: Double?) -> WidgetStats {
        WidgetStats(id: id, name: id == nil ? nil : "Site", color: id == nil ? nil : "#0066cc",
            online: id == nil ? 2 : 1, total: id == nil ? 2 : 1, at: at, minutes: 5,
            users: users, available: 5, need: 1, rpm: 12, tpm: 34, today: cost, lifetime: cost,
            tokens: 100, cpu: 25, ram: 31, sla: 98, ttft: 250, points: [Int(users)], codes: [429, 529],
            values: [1, nil], limits: nil, coverage: [1, 0], e429: 1, e529: nil)
    }
    let stale = time - 10_000
    let base = WidgetData(summary: row(nil, stale, 6, 20), sites: [row(a, stale, 3, 10), row(b, stale, 3, 10)])
    let one = R.merge(base, updates: [a: row(a, time, 4, 11)])
    precondition(one.sites[0].at == time && one.sites[1].at == stale && one.summary.at == stale)
    typealias P = WidgetPresentation
    precondition(P.refreshID(nil) == nil && P.refreshID("all") == nil && P.refreshID(b) == b)
    precondition(P.refreshID("removed") != nil)
    let hidden = P.projected(one.sites[0], hideAmounts: true, at: now)
    precondition(hidden.today == nil && hidden.lifetime == nil && hidden.tokens == 100)
    let partialTime = now.addingTimeInterval(171)
    precondition(P.projected(one.summary, hideAmounts: false, at: partialTime).today == nil)
    precondition(P.projected(one.sites[1], hideAmounts: false, at: partialTime).today == nil)
    precondition(P.projected(one.sites[0], hideAmounts: false, at: partialTime).today == 11)
    let expiry = now.addingTimeInterval(180)
    precondition(P.projected(one.sites[0], hideAmounts: false, at: expiry).lifetime == nil)
    let boundaries = P.transitions(after: now, visible: [one.summary] + one.sites, noteEnd: now.addingTimeInterval(90))
    precondition(boundaries == [now.addingTimeInterval(90), now.addingTimeInterval(170), expiry])
    let midnight = Date(timeIntervalSince1970: 1_800_028_800)
    let yesterday = row(a, 1_800_028_799_000, 4, 42)
    let rollover = P.projected(yesterday, hideAmounts: false, at: midnight)
    precondition(rollover.today == nil && rollover.lifetime == nil && rollover.tokens == nil)
    precondition(P.transitions(after: midnight.addingTimeInterval(-1), visible: [yesterday], noteEnd: nil).first == midnight)
    print("PASS: refresh scope, per-row privacy, independent expiry and UTC+8 rollover.")
    let both = R.merge(base, updates: [a: row(a, time, 4, 11), b: row(b, time, 2, nil)])
    precondition(both.summary.at == time && both.summary.points == [6, 6] && both.summary.today == nil)
    precondition(both.summary.rpm == 24 && both.summary.tpm == 68 && both.summary.values == [2, nil])
    precondition(R.points(base.summary, users: 1, at: stale + 301_000) == [1])
    let data = try JSONEncoder().encode(both)
    precondition(WidgetData.decode(data, now: now)?.sites.count == 2)
    print("PASS: widget refresh billing, date, availability, partial freshness, full totals and real points.")
}
