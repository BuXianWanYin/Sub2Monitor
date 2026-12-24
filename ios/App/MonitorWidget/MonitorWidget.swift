import ActivityKit
import AppIntents
import Foundation
import SwiftUI
import WidgetKit

private let refreshURL = URL(string: "sub2monitor://refresh")!

// A stable opaque ID, not the editable display name, identifies each site.
struct MonitorSite: AppEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "监控范围"
    static let defaultQuery = SiteQuery()
    static let all = MonitorSite(id: "all", name: "全站")
    let id: String
    let name: String
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}

struct SiteQuery: EntityQuery {
    func suggestedEntities() async throws -> [MonitorSite] {
        let sites = WidgetData.read()?.sites ?? []
        return [.all] + sites.compactMap { site in
            guard let id = site.id, let name = site.name else { return nil }
            return MonitorSite(id: id, name: name)
        }
    }

    func entities(for identifiers: [String]) async throws -> [MonitorSite] {
        let choices = try await suggestedEntities()
        // Don't silently switch a deleted or temporarily locked site to "all".
        return identifiers.map { id in
            choices.first { $0.id == id } ?? MonitorSite(id: id, name: "站点不可用")
        }
    }

    func defaultResult() async -> MonitorSite? { .all }
}

struct MonitorConfiguration: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "监控概览"
    @Parameter(title: "监控范围") var site: MonitorSite?
    @Parameter(title: "显示消费金额", default: true) var showAmounts: Bool
}

struct MonitorEntry: TimelineEntry {
    let date: Date
    let stats: WidgetStats?
    let rows: [WidgetStats]
    let hidden: Bool
    let billable: Set<String>?
    let stale: Bool
    let missingSite: Bool
    let missingGroup: Bool
    let refreshNote: String?
    let refreshID: String?

    init(_ data: WidgetData?, at date: Date, site: MonitorSite? = nil, hideAmounts requestedHide: Bool = true,
         display: WidgetLocalRefresh.Display = WidgetLocalRefresh.display) {
        self.date = date
        let target = WidgetPresentation.refreshID(site?.id)
        billable = display.billable
        let eligible = target.map { display.billable?.contains($0) ?? true } ?? (display.billable?.isEmpty != true)
        let hideAmounts = requestedHide || !display.amounts || !eligible
        refreshID = target
        refreshNote = display.note(for: target, at: date)
        let all = target == nil
        let selected = all ? data?.summary : data?.sites.first { $0.id == target }
        let old = selected?.sampledAt.map { date.timeIntervalSince($0) >= WidgetData.freshness } ?? false
        stale = old
        missingSite = data != nil && selected == nil
        missingGroup = data == nil && WidgetData.fileURL == nil
        hidden = hideAmounts
        stats = selected.map { WidgetPresentation.projected($0, hideAmounts: hideAmounts, at: date) }
        rows = all ? (data?.sites.prefix(3).map { row in
            let excluded = display.billable?.contains(row.id ?? "") == false
            return WidgetPresentation.projected(row, hideAmounts: hideAmounts || excluded, at: date)
        } ?? []) : []
    }
}

struct MonitorProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> MonitorEntry {
        MonitorEntry(nil, at: .now)
    }

    func snapshot(for configuration: MonitorConfiguration, in context: Context) async -> MonitorEntry {
        let now = Date()
        if context.isPreview {
            let sample = galleryData(at: now)
            let site = context.family == .systemSmall ? MonitorSite(id: "s2", name: "S2") : nil
            return MonitorEntry(sample, at: now, site: site)
        }
        return MonitorEntry(WidgetData.read(), at: now, site: configuration.site, hideAmounts: !configuration.showAmounts)
    }

    func timeline(for configuration: MonitorConfiguration, in context: Context) async -> Timeline<MonitorEntry> {
        let data = WidgetData.read()
        let display = WidgetLocalRefresh.display
        func entry(_ date: Date) -> MonitorEntry {
            MonitorEntry(data, at: date, site: configuration.site, hideAmounts: !configuration.showAmounts,
                         display: display)
        }
        let current = entry(.now)
        let visible = [current.stats].compactMap { $0 } + current.rows
        let changes = WidgetPresentation.transitions(after: current.date, visible: visible,
                                                      noteEnd: current.refreshNote == nil ? nil : display.end)
        let entries = [current] + changes.map(entry)
        // The host pushes changes. A retry also recovers a protected file after unlock.
        return Timeline(entries: entries, policy: .after(current.date.addingTimeInterval(15 * 60)))
    }

    private func galleryData(at date: Date) -> WidgetData {
        func sample(_ name: String?, _ color: String?, _ available: Double, _ points: [Int]) -> WidgetStats {
            let count = name == nil ? 3 : 1
            let load: (need: Double, rpm: Double, tpm: Double, tokens: Double)
            let quality: (cpu: Double, ram: Double, sla: Double, ttft: Double)
            switch name ?? "" {
            case "S2":
                load = (94, 3600, 236_800_000, 410_000_000_000)
                quality = (46, 67, 99.92, 740)
            case "S4":
                load = (60, 2200, 128_400_000, 212_000_000_000)
                quality = (80, 90, 99.68, 1160)
            case "P1":
                load = (26, 1200, 64_800_000, 22_770_000_000)
                quality = (93, 74, 99.97, 620)
            default:
                load = (180, 7000, 430_000_000, 644_770_000_000)
                quality = (0, 0, 0, 0)
            }
            return WidgetStats(
                id: name?.lowercased(), name: name, color: color, online: count, total: count,
                at: Int64(date.timeIntervalSince1970 * 1000), minutes: 15, users: Double(points.last ?? 0),
                available: available, need: load.need, rpm: load.rpm, tpm: load.tpm,
                today: nil, tokens: load.tokens,
                cpu: quality.cpu, ram: quality.ram, sla: quality.sla, ttft: quality.ttft,
                points: points,
                codes: nil, values: nil, limits: nil, coverage: nil, e429: nil, e529: nil
            )
        }
        let sites = [
            sample("S2", "#00b978", 174, [331, 386, 355, 448, 522, 419, 606, 641, 538, 611, 697, 663, 765]),
            sample("S4", "#087dff", 71, [302, 237, 267, 312, 259, 282, 265, 339, 311, 272, 324, 318, 369]),
            sample("P1", "#9843ff", 54, [180, 223, 290, 207, 249, 249, 312, 283, 256, 225, 253, 316, 293])
        ]
        return WidgetData(summary: sample(nil, nil, 299, [1427]), sites: sites)
    }
}

private extension WidgetStats {
    var tint: Color {
        guard online > 0 else { return .gray }
        let rgb = UInt64((color ?? "#00b978").dropFirst(), radix: 16) ?? 0x00b978
        return Color(red: Double((rgb >> 16) & 255) / 255, green: Double((rgb >> 8) & 255) / 255,
                     blue: Double(rgb & 255) / 255)
    }

    var lowCapacity: Bool {
        guard let available, let need else { return false }
        return available < need
    }
}

private func compact(_ value: Double?) -> String {
    guard let value else { return "—" }
    let units = ["", "K", "M", "B", "T", "P"]
    var number = value
    var index = 0
    while number >= 1000 && index + 1 < units.count {
        index += 1
        number /= 1000
    }
    return number.formatted(.number.precision(.fractionLength(0...2))) + units[index]
}

private struct Crystal: View {
    @Environment(\.colorScheme) private var scheme
    let tint: Color

    var body: some View {
        let night = scheme == .dark
        let pearl = Color(red: 0.89, green: 0.95, blue: 1)
        let midnight = Color(red: 0.04, green: 0.08, blue: 0.16)
        let smoke = Color(red: 0.16, green: 0.22, blue: 0.32)
        ZStack {
            Rectangle().fill(.ultraThinMaterial)
            LinearGradient(colors: night ? [smoke.opacity(0.95), midnight.opacity(0.92)] :
                            [.white.opacity(0.91), pearl.opacity(0.78)],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
            RadialGradient(colors: [tint.opacity(night ? 0.19 : 0.13), .clear],
                           center: .bottomTrailing, startRadius: 0, endRadius: 215)
            ContainerRelativeShape().strokeBorder(
                LinearGradient(colors: [.white.opacity(night ? 0.38 : 1), .white.opacity(0.04), .white.opacity(0.3)],
                               startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: 1)
        }
    }
}

// WidgetKit archives SwiftUI snapshots, so use plain paths rather than
// depending on Canvas' drawing closure being evaluated by the widget host.
private struct TrendPath: Shape {
    enum Part: Sendable { case area, line, end }
    let samples: [Int]
    let part: Part
    let inset: CGFloat

    func path(in rect: CGRect) -> Path {
        guard samples.count > 1, rect.width > 0, rect.height > 0,
              let low = samples.min(), let high = samples.max() else { return Path() }
        let pad = min(inset, min(rect.width, rect.height) / 4)
        let plot = rect.insetBy(dx: pad, dy: pad)
        let step = plot.width / CGFloat(samples.count - 1)
        func position(_ index: Int) -> CGPoint {
            let fraction: CGFloat = high == low ? 0.5 : CGFloat(samples[index] - low) / CGFloat(high - low)
            return CGPoint(x: plot.minX + CGFloat(index) * step, y: plot.maxY - fraction * plot.height)
        }
        if part == .end {
            let end = position(samples.count - 1)
            let radius = pad * 0.64
            return Path(ellipseIn: CGRect(x: end.x - radius, y: end.y - radius,
                                          width: 2 * radius, height: 2 * radius))
        }
        var result = Path()
        var previous = position(0)
        result.move(to: previous)
        for index in 1..<samples.count {
            let next = position(index)
            let mid = (previous.x + next.x) / 2
            result.addCurve(to: next, control1: CGPoint(x: mid, y: previous.y),
                            control2: CGPoint(x: mid, y: next.y))
            previous = next
        }
        if part == .area {
            result.addLine(to: CGPoint(x: plot.maxX, y: rect.maxY))
            result.addLine(to: CGPoint(x: plot.minX, y: rect.maxY))
            result.closeSubpath()
        }
        return result
    }
}

private struct Sparkline: View {
    let points: [Int]
    let minutes: Int
    let tint: Color
    let expanded: Bool
    let offline: Bool

    init(stats: WidgetStats, expanded: Bool = false) {
        points = stats.points
        minutes = stats.minutes
        tint = stats.tint
        self.expanded = expanded
        offline = stats.online == 0
    }

    init(state: MonitorActivityAttributes.ContentState) {
        points = state.points
        minutes = state.minutes
        tint = .mint
        expanded = false
        offline = false
    }

    @Environment(\.colorScheme) private var scheme
    private var inset: CGFloat { expanded ? 6.5 : 4.5 }

    var body: some View {
        Group {
            if offline || points.isEmpty {
                Text(offline ? "离线" : "暂无趋势")
                    .font(.caption2).foregroundStyle(.secondary)
            } else if points.count == 1 {
                HStack(spacing: 3) {
                    Circle().fill(tint).frame(width: 6, height: 6).widgetAccentable()
                    Text("采样中").font(.system(size: 10, weight: .medium)).foregroundStyle(.secondary)
                }
                .accessibilityElement(children: .combine)
            } else {
                ZStack {
                    TrendPath(samples: points, part: .area, inset: inset)
                        .fill(LinearGradient(colors: [tint.opacity(0.35), tint.opacity(0.015)],
                                             startPoint: .top, endPoint: .bottom))
                    TrendPath(samples: points, part: .line, inset: inset)
                        .stroke(tint, style: StrokeStyle(lineWidth: expanded ? 2.7 : 1.9, lineCap: .round))
                    TrendPath(samples: points, part: .end, inset: inset)
                        .fill(scheme == .dark ? Color.black : Color.white)
                    TrendPath(samples: points, part: .end, inset: inset)
                        .stroke(tint, lineWidth: expanded ? 2.7 : 1.8)
                }
                .widgetAccentable()
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("最近 \(minutes) 分钟并发趋势")
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .clipped()
    }
}

// The widget extension, not the dashboard, performs this user-initiated action.
// The existing Live Activity link remains separate.
#if os(iOS)
struct RefreshMonitorIntent: AppIntent {
    static var title: LocalizedStringResource = "刷新监控"
    static var openAppWhenRun: Bool { false }
    static var isDiscoverable: Bool { false }
    static var authenticationPolicy: IntentAuthenticationPolicy { .requiresLocalDeviceAuthentication }

    @Parameter(title: "站点") var siteID: String?
    init() {}
    init(_ id: String?) { self.siteID = id }

    func perform() async throws -> some IntentResult {
        if let siteID, WidgetSiteRoute.destination(siteID) == nil { return .result() }
        await WidgetLocalRefresh.refresh(siteID: siteID)
        return .result()
    }
}
#endif

private struct RefreshControl: View {
    var wholeCard = false
    var showTitle = true
    var roomier = false
    var targetID: String? = nil

    private var label: some View {
        HStack(spacing: 4) {
            Image(systemName: "arrow.clockwise")
            if showTitle { Text("刷新") }
        }
        .font(.system(size: 12, weight: .semibold))
        .padding(.horizontal, showTitle ? 9 : 5)
        .frame(minWidth: 22, minHeight: showTitle ? 26 : 22)
        .foregroundStyle(.primary)
        .background(Color.primary.opacity(0.09), in: Capsule())
        .fixedSize()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(roomier ? "在桌面刷新监控" : "打开 Sub2Monitor 刷新")
    }

    var body: some View {
        if roomier {
#if os(iOS)
            Button(intent: RefreshMonitorIntent(targetID)) {
                label.frame(minWidth: wholeCard ? 30 : 44, minHeight: showTitle ? 38 : 32)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .padding(.vertical, showTitle ? -6 : -5)
#else
            label
#endif
        } else {
            Link(destination: refreshURL) { label }
        }
    }
}

// A pale glass tile in daylight, a smoked pane after dark. Shape and tint
// are local to the tile, so iOS can still tint/remove the widget container.
private struct SitePane: View {
    let tint: Color
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let dark = scheme == .dark
        let pane = RoundedRectangle(cornerRadius: 14, style: .continuous)
        pane.fill(dark ? Color.white.opacity(0.055) : Color.white.opacity(0.43))
            .overlay(pane.fill(LinearGradient(colors: [tint.opacity(dark ? 0.08 : 0.06), Color.clear],
                                              startPoint: .leading, endPoint: .trailing)))
            .overlay(pane.strokeBorder(Color.white.opacity(dark ? 0.11 : 0.68), lineWidth: 0.75))
    }
}

private struct MonitorView: View {
    let entry: MonitorEntry
    @Environment(\.widgetFamily) private var family
    @Environment(\.colorScheme) private var scheme
    @Environment(\.showsWidgetContainerBackground) private var showsBackground
    private var wide: Bool { family == .systemExtraLarge }
    private var small: Bool { family == .systemSmall }
    private var medium: Bool { family == .systemMedium }
    private var night: Bool { scheme == .dark }
    private var hideAmounts: Bool { entry.hidden || !showsBackground }
    private func showMoney(_ stats: WidgetStats) -> Bool {
        guard !hideAmounts else { return false }
        guard let id = stats.id else { return true }
        return entry.billable?.contains(id) ?? true
    }

    var body: some View {
        Group {
            if let stats = entry.stats {
                if small {
                    compactCard(WidgetPresentation.loneSite(summary: stats, rows: entry.rows) ?? stats)
                } else if family == .systemLarge {
                    largeBoard(stats)
                } else if medium, let only = WidgetPresentation.loneSite(summary: stats, rows: entry.rows) {
                    mediumDetail(only)
                } else if stats.id != nil || entry.rows.isEmpty {
                    detail(stats)
                } else if medium {
                    miniBoard(stats)
                } else if wide && !night {
                    splitBoard(stats)
                } else {
                    overview(stats)
                }
            } else {
                VStack(spacing: 7) {
                    Image(systemName: entry.missingGroup ? "exclamationmark.triangle" : "chart.xyaxis.line")
                        .font(.title2).foregroundStyle(.secondary)
                    Text(entry.missingGroup ? "共享空间不可用" : entry.missingSite ? "站点不可用" : "待同步")
                        .font(.headline)
                    Text(entry.missingGroup ? "请检查签名与共享组" : entry.missingSite ? "编辑小组件选择站点" : "解锁后打开应用刷新")
                        .font(.caption).foregroundStyle(.secondary)
                    if !entry.missingSite && !entry.missingGroup {
                        RefreshControl(wholeCard: small, roomier: true, targetID: entry.refreshID)
                    }
                }
            }
        }
        .fontDesign(.rounded)
        .lineLimit(1)
        .minimumScaleFactor(0.7)
        .dynamicTypeSize(...DynamicTypeSize.large)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .padding(small ? 8 : medium ? 7 : wide ? 14 : 11)
        .privacySensitive()
        .containerBackground(for: .widget) { Crystal(tint: entry.stats?.tint ?? .mint) }
        .widgetURL(primaryDestination)
    }

    private var primaryDestination: URL {
        guard !small, showsBackground, let stats = entry.stats else { return refreshURL }
        let site = WidgetPresentation.loneSite(summary: stats, rows: entry.rows) ?? stats
        return WidgetSiteRoute.destination(site.id) ?? refreshURL
    }

    @ViewBuilder private func siteLink<Content: View>(_ site: WidgetStats,
                                                     @ViewBuilder content: () -> Content) -> some View {
        if showsBackground, let destination = WidgetSiteRoute.destination(site.id) {
            Link(destination: destination) {
                content().contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .accessibilityHint("打开站点详情")
        } else {
            content()
        }
    }

    private func badge(_ stats: WidgetStats) -> some View {
        let name = stats.id == nil ? "全站" : (showsBackground ? stats.name ?? "单站" : "单站")
        return HStack(spacing: 5) {
            if !night {
                Circle().fill(stats.tint).frame(width: 7, height: 7).widgetAccentable()
            }
            Text(name).font(.system(size: medium ? 11 : wide || small ? 14 : 12, weight: .bold))
        }
        .padding(.horizontal, night ? 7 : 0)
        .padding(.vertical, night ? 1 : 0)
        .background(Capsule().fill(stats.tint.opacity(night ? 0.45 : 0)))
    }

    private func heading(_ stats: WidgetStats) -> some View {
        HStack(spacing: small ? 4 : 7) {
            badge(stats)
            if stats.id == nil && !small {
                Text("\(stats.online)/\(stats.total) 在线").font(.caption).foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
            timestamp(stats)
            RefreshControl(wholeCard: small, showTitle: !small && !medium, roomier: true, targetID: entry.stats?.id)
        }
    }

    private func timestamp(_ stats: WidgetStats, condensed: Bool = false) -> some View {
        HStack(spacing: 3) {
            if let date = stats.sampledAt {
                let collecting = stats.points.count < 2 && stats.users != nil
                if let message = entry.refreshNote, !small {
                    Text(message).font(.system(size: 10, weight: .medium))
                        .frame(maxWidth: condensed || medium ? 66 : 112)
                } else if condensed {
                    Image(systemName: entry.stale ? "clock.badge.exclamationmark" :
                            (collecting ? "clock" : "checkmark.circle"))
                        .foregroundStyle(entry.stale ? Color.orange : (collecting ? .secondary : .green))
                        .accessibilityLabel(entry.stale ? "已过期" : (collecting ? "采样中" : "已更新"))
                } else if entry.stale {
                    Text("已过期").foregroundStyle(.orange)
                } else if !small && !medium {
                    Text(collecting ? "采样中" : "已更新")
                }
                if (entry.refreshNote == nil || (!condensed && !medium)) && (!small || !entry.stale) {
                    if entry.stale && !Calendar.current.isDate(date, inSameDayAs: entry.date) {
                        Text(date.formatted(.dateTime.month(.twoDigits).day(.twoDigits).hour().minute()))
                    } else {
                        Text(date, style: .time).monospacedDigit()
                    }
                }
            } else {
                Text(entry.refreshNote ?? "离线")
            }
        }
        .font(.system(size: small ? 10 : 11, weight: .medium))
        .foregroundStyle(.secondary)
        .layoutPriority(1)
    }

    private func integer(_ value: Double?) -> String {
        value.map { $0.formatted(.number.precision(.fractionLength(0))) } ?? "—"
    }

    private func amount(_ value: Double?, precise: Bool = false) -> String {
        guard !hideAmounts else { return "••••" }
        guard let value else { return "—" }
        let digits = precise || value < 1_000 ? 2 : 0
        return "$" + value.formatted(.number.precision(.fractionLength(digits)))
    }

    private func headline(_ stats: WidgetStats, size: CGFloat) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 5) {
            Text(stats.online < stats.total && stats.id == nil ? "在线并发" : "并发")
                .font(.system(size: small || medium ? 11 : 13, weight: .medium))
                .foregroundStyle(.secondary)
            Text(integer(stats.users))
                .font(.system(size: size, weight: .bold, design: .rounded)).tracking(-0.6)
        }
    }

    private func capacity(_ stats: WidgetStats, size: CGFloat = 12) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Text("可用").foregroundStyle(.secondary)
            Text("\(integer(stats.available))/\(integer(stats.need))").bold()
                .foregroundStyle(stats.lowCapacity ? Color.red : Color.primary)
        }
        .font(.system(size: size))
        .monospacedDigit()
    }

    private func pair(_ label: String, _ value: String, size: CGFloat = 11, color: Color = .primary) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 3) {
            Text(label).font(.system(size: size - 1, weight: .medium)).foregroundStyle(.secondary)
            Text(value).font(.system(size: size, weight: .bold)).foregroundStyle(color)
        }.monospacedDigit().accessibilityElement(children: .combine)
    }

    private func usage(_ label: String, _ value: Double?, size: CGFloat) -> some View {
        let n = value ?? 0
        let tint: Color = n >= 90 ? .red : n >= 80 ? .orange : .green
        return HStack(spacing: 3) {
            ZStack {
                Circle().stroke(Color.secondary.opacity(0.20), lineWidth: 2)
                Circle().trim(from: 0, to: CGFloat(n / 100))
                    .stroke(tint, style: StrokeStyle(lineWidth: 2, lineCap: .round))
                    .rotationEffect(.degrees(-90))
            }
            .frame(width: size - 2, height: size - 2)
            .widgetAccentable()
            pair(label, value == nil ? "—" : integer(value) + "%", size: size)
        }.accessibilityElement(children: .combine)
    }

    private func service(_ stats: WidgetStats, size: CGFloat) -> some View {
        let sla = stats.sla.map { $0.formatted(.number.precision(.fractionLength(0...2))) + "%" } ?? "—"
        let tone: Color = (stats.sla ?? 100) < 95 ? .orange : .primary
        return HStack(spacing: 4) {
            pair("SLA", sla, size: size, color: tone)
            Spacer(minLength: 0)
            pair("TTFT", WidgetPresentation.latency(stats.ttft), size: size).layoutPriority(1)
        }
    }

    private func resources(_ stats: WidgetStats, size: CGFloat) -> some View {
        HStack(spacing: 4) {
            usage("CPU", stats.cpu, size: size)
            Spacer(minLength: 0)
            usage("RAM", stats.ram, size: size)
        }
    }

    private func rates(_ stats: WidgetStats, size: CGFloat) -> some View {
        HStack(spacing: 4) {
            pair("RPM", compact(stats.rpm), size: size)
            Spacer(minLength: 0)
            pair("TPM", compact(stats.tpm), size: size)
        }
    }

    private func metrics(_ stats: WidgetStats, size: CGFloat, gap: CGFloat) -> some View {
        VStack(spacing: gap) {
            rates(stats, size: size)
            resources(stats, size: size)
            service(stats, size: size)
        }
    }

    private func spending(_ stats: WidgetStats, size: CGFloat) -> some View {
        HStack(spacing: 4) {
            if showMoney(stats) {
                pair("今日", amount(stats.today), size: size)
                Spacer(minLength: 0)
                pair("累计", amount(stats.lifetime), size: size)
                Spacer(minLength: 0)
            }
            pair("Token", compact(stats.tokens), size: size)
        }.frame(maxWidth: .infinity, alignment: .leading)
    }

    private func metric(_ label: String, _ value: String, size: CGFloat = 17) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(entry.stale ? label.replacingOccurrences(of: "今日", with: "当日") : label)
                .font(.system(size: 11, weight: .medium)).foregroundStyle(.secondary)
            Text(value).font(.system(size: size, weight: .bold, design: .rounded))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private func footer(_ stats: WidgetStats) -> some View {
        HStack(spacing: 5) {
            if hideAmounts {
                metric("RPM", compact(stats.rpm))
                metric("TPM", compact(stats.tpm))
            } else {
                metric("今日消费", amount(stats.today, precise: true), size: wide ? 17 : 15)
                metric("累计消费", amount(stats.lifetime, precise: true), size: wide ? 17 : 15)
            }
            metric("今日 Token", compact(stats.tokens))
        }
    }

    private func compactMoney(_ value: Double?) -> String {
        guard !entry.stale, !hideAmounts, let value else { return "—" }
        return value < 1_000 ? amount(value, precise: true) : "$" + compact(value)
    }

    private func compactCard(_ stats: WidgetStats) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            HStack(spacing: 3) {
                badge(stats)
                Spacer(minLength: 0)
                if let message = entry.refreshNote {
                    Text(message).font(.system(size: 9)).foregroundStyle(.secondary)
                } else { timestamp(stats) }
                RefreshControl(wholeCard: true, showTitle: false, roomier: true, targetID: entry.stats?.id)
            }
            HStack(alignment: .firstTextBaseline, spacing: 2) {
                headline(stats, size: 16)
                Spacer(minLength: 0)
                capacity(stats, size: 10)
            }
            Sparkline(stats: stats).frame(minHeight: 19, maxHeight: .infinity)
            rates(stats, size: 10)
            if stats.id != nil {
                resources(stats, size: 10)
                service(stats, size: 10)
            }
            HStack(spacing: 3) {
                if !hideAmounts { pair("今日", compactMoney(stats.today), size: 10) }
                Spacer(minLength: 0)
                pair("Token", compact(stats.tokens), size: 10)
            }
            if !hideAmounts {
                pair("累计", compactMoney(stats.lifetime), size: 10)
            }
        }
    }

    // The multi-site summary retains all visible traces.
    private func miniBoard(_ stats: WidgetStats) -> some View {
        VStack(spacing: 2) {
            HStack(spacing: 5) {
                Text("全站").font(.system(size: 12, weight: .bold))
                headline(stats, size: 17)
                Spacer(minLength: 1)
                Text("\(stats.online)/\(stats.total) 在线").font(.system(size: 10))
                timestamp(stats)
                RefreshControl(showTitle: false, roomier: true, targetID: entry.stats?.id)
            }
            ForEach(entry.rows, id: \.id) { site in
                siteLink(site) {
                    HStack(spacing: 4) {
                        badge(site).frame(width: 37, alignment: .leading)
                        VStack(alignment: .leading, spacing: 0) {
                            Text(integer(site.users)).font(.system(size: 13, weight: .bold))
                            capacity(site, size: 9)
                        }.frame(width: 56, alignment: .leading)
                        Sparkline(stats: site)
                            .frame(minWidth: 40, maxWidth: .infinity, minHeight: 22, maxHeight: .infinity)
                        metrics(site, size: 9.5, gap: 0).frame(width: 126)
                    }
                    .frame(maxHeight: .infinity)
                    .accessibilityElement(children: .combine)
                }
            }
            if hideAmounts {
                HStack(spacing: 10) {
                    rates(stats, size: 11)
                    pair("Token", compact(stats.tokens))
                }
            } else {
                spending(stats, size: 11)
            }
        }
    }

    @ViewBuilder private func largeBoard(_ stats: WidgetStats) -> some View {
        switch WidgetPresentation.largeLayout(summary: stats, rows: entry.rows) {
        case .single:
            // Keep the all-sites intent: only the presentation changes.
            largeSingle(WidgetPresentation.loneSite(summary: stats, rows: entry.rows) ?? stats)
        case .double:
            pairedBoard(stats)
        case .stacked:
            overview(stats)
        }
    }

    private func largeSingle(_ site: WidgetStats) -> some View {
        GeometryReader { box in
            let tight = box.size.height < 285 || box.size.width < 300
            let gap: CGFloat = tight ? 4 : 6
            let text: CGFloat = tight ? 12 : 13
            VStack(spacing: gap) {
                HStack(spacing: 6) {
                    badge(site)
                    Text("\(site.minutes) 分钟趋势").font(.caption).foregroundStyle(.secondary)
                    Spacer(minLength: 0)
                    timestamp(site)
                    RefreshControl(roomier: true, targetID: entry.stats?.id)
                }
                siteLink(site) {
                    VStack(spacing: gap) {
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            headline(site, size: tight ? 25 : 32)
                            Spacer(minLength: 0)
                            capacity(site, size: tight ? 13 : 15)
                        }
                        Sparkline(stats: site, expanded: true)
                            .frame(width: box.size.width, height: box.size.height * 0.40)
                        HStack(spacing: gap) {
                            if !hideAmounts {
                                VStack(alignment: .leading, spacing: gap) {
                                    pair("RPM", compact(site.rpm), size: text)
                                    pair("TPM", compact(site.tpm), size: text)
                                }.frame(maxWidth: .infinity, alignment: .leading)
                                Divider()
                            }
                            VStack(alignment: .leading, spacing: gap) {
                                usage("CPU", site.cpu, size: text)
                                usage("RAM", site.ram, size: text)
                            }.frame(maxWidth: .infinity, alignment: .leading)
                            Divider()
                            VStack(alignment: .leading, spacing: gap) {
                                pair("SLA", site.sla.map { $0.formatted(.number.precision(.fractionLength(0...2))) + "%" } ?? "—",
                                     size: text, color: (site.sla ?? 100) < 95 ? .orange : .primary)
                                pair("TTFT", WidgetPresentation.latency(site.ttft), size: text)
                            }.frame(maxWidth: .infinity, alignment: .leading)
                        }
                        .fixedSize(horizontal: false, vertical: true)
                        Divider()
                        footer(site)
                    }.frame(maxWidth: .infinity)
                }
            }
            .frame(width: box.size.width, height: box.size.height)
        }
    }

    private func pairedBoard(_ stats: WidgetStats) -> some View {
        VStack(spacing: 6) {
            overviewHeader(stats)
            GeometryReader { box in
                let height = max(0, (box.size.height - 6) / 2)
                VStack(spacing: 6) {
                    ForEach(entry.rows, id: \.id) { site in
                        siteLink(site) {
                            pairedTile(site, height: height)
                                .frame(width: box.size.width, height: height)
                                .background(SitePane(tint: site.tint))
                                .accessibilityElement(children: .combine)
                        }
                    }
                }
            }
            footer(stats)
        }
    }

    private func pairedTile(_ site: WidgetStats, height: CGFloat) -> some View {
        let tight = height < 104
        let text: CGFloat = tight ? 10 : 11
        return VStack(spacing: tight ? 2 : 3) {
            HStack(spacing: 5) {
                badge(site).frame(maxWidth: 58, alignment: .leading)
                Text(integer(site.users)).font(.system(size: tight ? 15 : 17, weight: .bold))
                    .accessibilityLabel("并发 " + integer(site.users))
                Spacer(minLength: 0)
                capacity(site, size: text)
                pair("RPM", compact(site.rpm), size: text)
                pair("TPM", compact(site.tpm), size: text)
            }
            Sparkline(stats: site)
                .frame(maxWidth: .infinity, minHeight: 22, maxHeight: .infinity)
            HStack(spacing: 7) {
                resources(site, size: text)
                service(site, size: text)
            }.fixedSize(horizontal: false, vertical: true)
            if !hideAmounts { spending(site, size: text) }
        }
        .padding(.horizontal, 8)
        .padding(.vertical, tight ? 3 : 5)
    }

    private func overviewHeader(_ stats: WidgetStats) -> some View {
        HStack(spacing: wide ? 7 : 4) {
            headline(stats, size: wide ? 24 : 18)
                .layoutPriority(1)
            capacity(stats, size: wide ? 14 : 12)
            if wide && !hideAmounts {
                rates(stats, size: 13).frame(maxWidth: 158)
            }
            Spacer(minLength: 1)
            Text("\(stats.online)/\(stats.total)").font(.system(size: 10)).foregroundStyle(.secondary)
                .accessibilityLabel("在线 \(stats.online) / \(stats.total)")
            timestamp(stats, condensed: !wide)
            RefreshControl(showTitle: false, roomier: true, targetID: entry.stats?.id)
        }
    }

    private func overview(_ stats: WidgetStats) -> some View {
        VStack(spacing: 6) {
            overviewHeader(stats)
            if wide {
                HStack(spacing: 7) {
                    ForEach(entry.rows, id: \.id) { site in
                        siteLink(site) { nightColumn(site) }
                    }
                }
            } else {
                VStack(spacing: 6) {
                    ForEach(entry.rows, id: \.id) { site in
                        siteLink(site) { siteTile(site) }
                    }
                }
            }
            footer(stats)
        }
    }

    private func siteTile(_ site: WidgetStats) -> some View {
        VStack(spacing: 3) {
            HStack(spacing: 7) {
                VStack(alignment: .leading, spacing: 0) {
                    badge(site)
                    Text(integer(site.users)).font(.system(size: wide ? 20 : 16, weight: .bold))
                    capacity(site, size: wide ? 11 : 10)
                }.frame(width: wide ? 78 : 65, alignment: .leading)
                Sparkline(stats: site)
                    .frame(minWidth: 36, maxWidth: .infinity, minHeight: 30, maxHeight: .infinity)
                metrics(site, size: wide ? 12 : 10.5, gap: wide ? 3 : 2)
                    .frame(width: wide ? 161 : 134)
            }.frame(maxHeight: .infinity)
            if !hideAmounts || wide { spending(site, size: wide ? 12 : 10.5) }
        }
        .padding(.horizontal, 8)
        .padding(.vertical, wide ? 4 : 3)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(SitePane(tint: site.tint))
        .accessibilityElement(children: .combine)
    }

    private func nightColumn(_ site: WidgetStats) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            badge(site)
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(integer(site.users)).font(.system(size: 22, weight: .bold))
                Spacer(minLength: 1)
                capacity(site, size: 11)
            }
            Sparkline(stats: site)
                .frame(minHeight: 24, maxHeight: .infinity)
            metrics(site, size: 11.5, gap: 3)
            if showMoney(site) {
                Divider()
                HStack(spacing: 4) {
                    pair("今日", amount(site.today), size: 11)
                    Spacer(minLength: 0)
                    pair("累计", amount(site.lifetime), size: 11)
                }
            }
            pair("Token", compact(site.tokens), size: 12)
        }
        .padding(9)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(SitePane(tint: site.tint))
        .accessibilityElement(children: .combine)
    }

    private func splitBoard(_ stats: WidgetStats) -> some View {
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 4) {
                    Text("全站").font(.system(size: 14, weight: .bold))
                    Text("\(stats.online)/\(stats.total) 在线").font(.system(size: 10))
                    Spacer(minLength: 0)
                    RefreshControl(showTitle: false, roomier: true, targetID: entry.stats?.id)
                }
                headline(stats, size: 26)
                capacity(stats, size: 14)
                timestamp(stats)
                Spacer(minLength: 0)
                Divider()
                HStack(spacing: 5) {
                    metric("RPM", compact(stats.rpm), size: 15)
                    metric("TPM", compact(stats.tpm), size: 15)
                }
                Spacer(minLength: 0)
                if !hideAmounts {
                    metric("今日消费", amount(stats.today, precise: true), size: 18)
                    metric("累计消费", amount(stats.lifetime, precise: true), size: 18)
                }
                metric("今日 Token", compact(stats.tokens), size: 18)
            }.frame(width: 128)
            VStack(spacing: 6) {
                ForEach(entry.rows, id: \.id) { site in
                    siteLink(site) { siteTile(site) }
                }
            }
        }
    }

    // Single source, single headline. Keep the chart wide even when
    // spending is visible; the device decides the widget height.
    private func mediumDetail(_ stats: WidgetStats) -> some View {
        VStack(spacing: hideAmounts ? 5 : 3) {
            HStack(spacing: 6) {
                badge(stats).frame(maxWidth: 54, alignment: .leading)
                headline(stats, size: 20)
                Spacer(minLength: 0)
                capacity(stats, size: 12)
                timestamp(stats)
                RefreshControl(showTitle: false, roomier: true, targetID: entry.stats?.id)
            }
            siteLink(stats) {
                VStack(spacing: hideAmounts ? 5 : 3) {
                    Sparkline(stats: stats)
                        .frame(maxWidth: .infinity, minHeight: hideAmounts ? 42 : 32, maxHeight: .infinity)
                    HStack(spacing: 8) {
                        resources(stats, size: 11)
                        service(stats, size: 11)
                    }
                    .fixedSize(horizontal: false, vertical: true)
                    Divider()
                    HStack(spacing: 6) {
                        pair("RPM", compact(stats.rpm), size: 12)
                        Spacer(minLength: 0)
                        pair("TPM", compact(stats.tpm), size: 12)
                        Spacer(minLength: 0)
                        pair("Token", compact(stats.tokens), size: 12)
                    }
                    if !hideAmounts {
                        HStack(spacing: 8) {
                            pair("今日", amount(stats.today, precise: true), size: 12)
                            Spacer(minLength: 0)
                            pair("累计", amount(stats.lifetime, precise: true), size: 12)
                        }.monospacedDigit()
                    }
                }.frame(maxWidth: .infinity)
            }
        }
    }

    @ViewBuilder private func detail(_ stats: WidgetStats) -> some View {
        if medium {
            mediumDetail(stats)
        } else {
            VStack(alignment: .leading, spacing: 9) {
                heading(stats)
                HStack(alignment: .firstTextBaseline) {
                    headline(stats, size: 36)
                    Spacer(minLength: 3)
                    Text("\(stats.minutes) 分钟趋势").font(.caption).foregroundStyle(.secondary)
                    capacity(stats)
                }
                Sparkline(stats: stats, expanded: true)
                    .frame(minHeight: 44, maxHeight: .infinity)
                if !hideAmounts { rates(stats, size: 14) }
                resources(stats, size: 14)
                service(stats, size: 14)
                Divider()
                footer(stats)
            }
        }
    }
}

struct MonitorWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: WidgetData.kind, intent: MonitorConfiguration.self, provider: MonitorProvider()) {
            MonitorView(entry: $0)
        }
        .configurationDisplayName("Sub2Monitor · 监控概览")
        .description("长按选站或关闭消费显示，点刷新图标原地更新。")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .systemExtraLarge])
        .contentMarginsDisabled()
    }
}

// Live Activities receive aggregate-only data. Never load widget grants, site
// names, costs or per-site snapshots from the shared container on a lock screen.
private struct LiveSummary: View {
    let context: ActivityViewContext<MonitorActivityAttributes>
    var island = false

    var body: some View {
        let state = context.state
        Group {
            if let stamp = state.sampledAt, !context.isStale {
                ViewThatFits(in: .horizontal) {
                    // Use the actual presentation width. An iPad can easily show
                    // this activity in a narrow column rather than full screen.
                    HStack(spacing: 12) {
                        metrics
                        VStack(alignment: .trailing, spacing: 3) {
                            Sparkline(state: state).frame(height: 30)
                            Text(stamp, style: .time).font(.caption2).foregroundStyle(.secondary)
                        }
                        .frame(minWidth: 112, maxWidth: 192)
                    }
                    .frame(minWidth: 406)
                    VStack(spacing: 6) {
                        metrics
                        HStack(spacing: 8) {
                            Sparkline(state: state).frame(height: island ? 22 : 26)
                            Text(stamp, style: .time).font(.caption2).foregroundStyle(.secondary)
                                .fixedSize(horizontal: true, vertical: false)
                        }
                    }
                }
            } else {
                HStack(spacing: 9) {
                    Image(systemName: "clock.badge.exclamationmark")
                        .foregroundStyle(.orange)
                    VStack(alignment: .leading, spacing: 3) {
                        if let stamp = state.sampledAt {
                            Text("旧快照 · \(stamp, style: .time)").foregroundStyle(.orange)
                        } else {
                            Text("待同步")
                        }
                        Text("轻点打开应用刷新").font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer(minLength: 0)
                }
            }
        }
        .fontDesign(.rounded)
        .monospacedDigit()
        .lineLimit(1)
        .minimumScaleFactor(0.62)
        .dynamicTypeSize(...DynamicTypeSize.large)
    }

    private var metrics: some View {
        let state = context.state
        return HStack(spacing: 8) {
            reading("在线", "\(state.online)/\(state.total)",
                    tint: state.online < state.total ? .orange : .mint)
            reading("并发", compact(state.users), tint: .white)
            reading("可用", compact(state.available), tint: .white)
        }
    }

    private func reading(_ label: String, _ value: String, tint: Color) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(value).font(island ? .headline : .title3.bold()).foregroundStyle(tint)
            Text(label).font(.caption2).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(label) \(value)")
    }
}

private struct MonitorLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: MonitorActivityAttributes.self) { context in
            VStack(spacing: 8) {
                HStack {
                    brand
                    Spacer(minLength: 4)
                    RefreshControl()
                }
                LiveSummary(context: context)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .background(
                LinearGradient(colors: [.mint.opacity(0.17), .blue.opacity(0.09), .purple.opacity(0.18)],
                               startPoint: .topLeading, endPoint: .bottomTrailing)
            )
            .foregroundStyle(.white)
            .activityBackgroundTint(Color(red: 0.04, green: 0.08, blue: 0.16).opacity(0.9))
            .activitySystemActionForegroundColor(.white)
            .widgetURL(refreshURL)
        } dynamicIsland: { context in
            let state = context.state
            let stale = context.isStale || state.sampledAt == nil
            let warning = stale || state.online < state.total
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    ViewThatFits(in: .horizontal) {
                        brand.fixedSize()
                        symbol(stale: stale, warning: warning)
                    }
                }
                DynamicIslandExpandedRegion(.trailing) {
                    RefreshControl()
                }
                DynamicIslandExpandedRegion(.bottom) {
                    LiveSummary(context: context, island: true)
                        .foregroundStyle(.white)
                        .padding(.horizontal, 6)
                }
            } compactLeading: {
                if !warning && state.points.count >= 2 {
                    Sparkline(state: state).frame(width: 32, height: 18)
                } else {
                    symbol(stale: stale, warning: warning)
                }
            } compactTrailing: {
                if stale {
                    Text(state.sampledAt == nil ? "待同步" : "已过期")
                        .font(.caption2).foregroundStyle(.orange)
                        .lineLimit(1).minimumScaleFactor(0.7)
                } else {
                    Text(compact(state.users))
                        .font(.caption.bold()).monospacedDigit()
                        .lineLimit(1).minimumScaleFactor(0.6)
                        .frame(maxWidth: 46)
                        .accessibilityLabel("并发 \(compact(state.users))")
                }
            } minimal: {
                symbol(stale: stale, warning: warning)
            }
            .widgetURL(refreshURL)
            .keylineTint(warning ? Color.orange : Color.mint)
        }
    }

    private var brand: some View {
        HStack(spacing: 5) {
            Image(systemName: "waveform.path.ecg").foregroundStyle(.mint)
            Text("Sub2Monitor")
        }
        .font(.subheadline.bold())
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }

    private func symbol(stale: Bool, warning: Bool) -> some View {
        Image(systemName: stale ? "arrow.clockwise" : warning ? "exclamationmark.circle" : "waveform.path.ecg")
            .foregroundStyle(warning ? Color.orange : Color.mint)
            .accessibilityLabel(stale ? "打开应用刷新" : warning ? "部分站点离线" : "Sub2Monitor")
    }
}

@main
struct MonitorWidgets: WidgetBundle {
    var body: some Widget {
        MonitorWidget()
        MonitorLiveActivity()
    }
}
