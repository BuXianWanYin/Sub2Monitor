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
    func row(_ id: String?, _ at: Int64, _ users: Double, _ cost: Double?, _ extra: [Int?] = []) -> WidgetStats {
        WidgetStats(id: id, name: id == nil ? nil : "Site", color: id == nil ? nil : "#0066cc",
            online: id == nil ? 2 : 1, total: id == nil ? 2 : 1, at: at, minutes: 5,
            users: users, available: 5, need: 1, rpm: 12, tpm: 34, today: cost, lifetime: cost,
            tokens: 100, cpu: 25, ram: 31, sla: 98, ttft: 250, points: [Int(users)],
            codes: extra.isEmpty ? [429, 529] : [429, 529, 503, 502],
            values: [1, nil] + extra, limits: nil, coverage: [1, 0] + extra.map { $0 == nil ? 0 : 1 },
            e429: 1, e529: nil)
    }
    let stale = time - 10_000
    let base = WidgetData(summary: row(nil, stale, 6, 20), sites: [row(a, stale, 3, 10), row(b, stale, 3, 10)])
    let one = R.merge(base, updates: [a: row(a, time, 4, 11)])
    precondition(one.sites[0].at == time && one.sites[1].at == stale && one.summary.at == stale)
    typealias P = WidgetPresentation
    // Compare with the original localized styles, including the compact-card threshold.
    for value in [0.0, price.0, 999.99, 1_000.0, 12_345.67] {
        for precise in [false, true] {
            let digits = precise || value < 1_000 ? 2 : 0
            let expected = "$" + value.formatted(.number.precision(.fractionLength(digits)))
            precondition(P.amount(value, precise: precise) == expected)
        }
        precondition(value.formatted(P.fraction) == value.formatted(.number.precision(.fractionLength(0...2))))
    }
    precondition(P.amount(nil, precise: true) == "—")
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
    precondition(both.summary.need == 2 && both.summary.available == 10)
    precondition(both.summary.rpm == 24 && both.summary.tpm == 68 && both.summary.values == [2, nil])
    precondition(both.summary.errorOnline == 2 && both.summary.coverage == [2,0])
    precondition(R.points(base.summary, users: 1, at: stale + 301_000) == [1])
    let data = try JSONEncoder().encode(both)
    precondition(WidgetData.decode(data, now: now)?.sites.count == 2)
    print("PASS: widget refresh billing, date, availability, partial freshness, full totals and real points.")
    // Two fronts, three backend pools (one shared). Front B owns a pool;
    // A does not. Incoming rows intentionally carry backend costs to verify
    // both exclusion from billing and per-site redaction.
    let pools = ["c","d","e"].map { String(repeating: $0, count: 32) }
    let ids = [a,b] + pools
    let summary = WidgetStats(id: nil, name: nil, color: nil, online: 5, total: 5,
        at: stale, minutes: 5, users: 8, available: 20, need: 2, rpm: 24, tpm: 68, today: 10,
        lifetime: 10, tokens: 200, cpu: nil, ram: nil, sla: nil, ttft: nil, points: [8],
        codes: [429,529,503,502], values: [5,nil,nil,nil], limits: nil, coverage: [5,0,0,0], e429: 5, e529: nil)
    let five = WidgetData(summary: summary, sites: ids.map { row($0, stale, 4, 5) })
    let changes = Dictionary(uniqueKeysWithValues: ids.enumerated().map { index, id in
        (id, row(id, time, Double(index+3), Double(index+1), index < 2 ? [4,index == 0 ? 3 : nil] : [nil,10]))
    })
    let frontA = R.Scope(includeTraffic: true, includeCapacity: false, includeBilling: true)
    let frontB = R.Scope(includeTraffic: true, includeCapacity: true, includeBilling: true)
    let pool = R.Scope(includeTraffic: false, includeCapacity: true, includeBilling: false)
    var roles = [a: frontA, b: frontB]
    for id in pools { roles[id] = pool }
    let grouped = R.merge(five, updates: changes, scopes: roles)
    let totals = grouped.summary
    precondition(totals.online == 5 && totals.total == 5 && totals.users == 7 && totals.points == [8,7])
    precondition(totals.today == 3 && totals.lifetime == 3 && totals.tokens == 200)
    precondition(totals.available == 20 && totals.need == 2 && totals.rpm == 24 && totals.tpm == 68)
    precondition(totals.e429 == 2 && grouped.sites.count == 5 && totals.errorOnline == 2)
    precondition(totals.values == [2,nil,8,nil] && totals.coverage == [2,0,2,1])
    let own = grouped.sites[2]
    precondition(own.values == [1,nil,nil,10])
    precondition(own.users == 5 && own.points == [5] && own.available == 5 && own.need == 1 && own.tokens == 100)
    precondition(own.today == nil && own.lifetime == nil && own.cpu == 25 && own.ttft == 250)
    let activity = MonitorActivityAttributes.ContentState(totals)
    precondition(activity.users == 7 && activity.available == 20 && activity.points == [8,7])
    let partial = R.merge(five, updates: [pools[0]: changes[pools[0]]!], scopes: roles)
    precondition(partial.summary.at == stale && partial.summary.today == 10)
    precondition(partial.summary.need == 2 && partial.sites[2].need == 1)
    precondition(partial.sites[2].at == time && partial.sites[2].today == nil)
    roles[b] = R.Scope(includeTraffic: true, includeCapacity: false, includeBilling: false)
    let limited = R.merge(five, updates: changes, scopes: roles)
    precondition(limited.summary.today == 1 && limited.summary.available == 15 && limited.summary.users == 7)
    precondition(limited.summary.need == 2)
    let onlyFront = R.merge(base, updates: [a: changes[a]!, b: changes[b]!], scopes: roles)
    precondition(onlyFront.summary.need == 2 && onlyFront.summary.available == nil)
    let onlyPool = R.merge(base, updates: [a: changes[a]!, b: changes[b]!], scopes: [a: pool, b: pool])
    precondition(onlyPool.summary.need == nil && onlyPool.summary.available == 10)
    precondition(onlyPool.summary.errorOnline == 0 && onlyPool.summary.values == [nil,nil])
    precondition(onlyPool.summary.coverage == [0,0] && onlyPool.summary.e429 == nil)
    var missing = changes
    missing[a] = row(a, time, 3, nil)
    precondition(R.merge(five, updates: missing, scopes: roles).summary.today == nil)
    let groupedData = try JSONEncoder().encode(grouped)
    precondition(WidgetData.decode(groupedData, now: now)?.summary.errorOnline == 2)
    precondition(WidgetData.decode(groupedData, now: now)?.sites[2].today == nil)
    precondition(!String(decoding: groupedData, as: UTF8.self).contains("includeBilling"))
    print("PASS: grouped Apple widget totals, own/shared pools, single site, Live Activity and redaction.")

}
