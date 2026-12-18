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
    @Parameter(title: "隐藏消费金额", default: true) var hideAmounts: Bool
}

struct MonitorEntry: TimelineEntry {
    let date: Date
    let stats: WidgetStats?
    let rows: [WidgetStats]
    let hidden: Bool
    let stale: Bool
    let missingSite: Bool
    let missingGroup: Bool

    init(_ data: WidgetData?, at date: Date, site: MonitorSite? = nil, hideAmounts: Bool = true) {
        self.date = date
        let all = (site ?? .all).id == MonitorSite.all.id
        var selected = all ? data?.summary : data?.sites.first { $0.id == site?.id }
        let old = selected?.sampledAt.map { date.timeIntervalSince($0) >= WidgetData.freshness } ?? false
        stale = old
        missingSite = data != nil && selected == nil
        missingGroup = data == nil && WidgetData.fileURL == nil
        hidden = hideAmounts
        // Hidden amounts never enter a rendered timeline, even as accessibility labels.
        if hideAmounts || old { selected?.today = nil }
        stats = selected
        rows = all ? (data?.sites.prefix(3).map { item in
            var row = item
            row.today = nil
            return row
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
        return MonitorEntry(WidgetData.read(), at: now, site: configuration.site, hideAmounts: configuration.hideAmounts)
    }

    func timeline(for configuration: MonitorConfiguration, in context: Context) async -> Timeline<MonitorEntry> {
        let data = WidgetData.read()
        func entry(_ date: Date) -> MonitorEntry {
            MonitorEntry(data, at: date, site: configuration.site, hideAmounts: configuration.hideAmounts)
        }
        let current = entry(.now)
        var entries = [current]
        if !current.stale, let sample = current.stats?.sampledAt {
            entries.append(entry(sample.addingTimeInterval(WidgetData.freshness)))
        }
        // The host pushes changes. A retry also recovers a protected file after unlock.
        return Timeline(entries: entries, policy: .after(current.date.addingTimeInterval(15 * 60)))
    }

    private func galleryData(at date: Date) -> WidgetData {
        func sample(_ name: String?, _ color: String?, _ available: Double, _ points: [Int]) -> WidgetStats {
            let count = name == nil ? 3 : 1
            return WidgetStats(
                id: name?.lowercased(), name: name, color: color, online: count, total: count,
                at: Int64(date.timeIntervalSince1970 * 1000), minutes: 15, users: Double(points.last ?? 0),
                available: available, need: nil, rpm: 3949, tpm: 26000000, today: nil, tokens: 86200000,
                cpu: 39, ram: 57, sla: 99.98, ttft: 598, points: points,
                codes: nil, values: nil, limits: nil, coverage: nil, e429: nil, e529: nil
            )
        }
        let sites = [
            sample("S2", "#00b978", 146, [331, 386, 355, 448, 522, 419, 606, 641, 538, 611, 697, 663, 765]),
            sample("S4", "#087dff", 71, [302, 237, 267, 312, 259, 282, 265, 339, 311, 272, 324, 318, 369]),
            sample("P1", "#9843ff", 54, [180, 223, 290, 207, 249, 249, 312, 283, 256, 225, 253, 316, 293])
        ]
        return WidgetData(summary: sample(nil, nil, 271, [1427]), sites: sites)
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

    var body: some View {
        if offline || points.isEmpty {
            Text(offline ? "离线" : "暂无趋势")
                .font(.caption2).foregroundStyle(.secondary)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            Canvas { context, size in
                let radius: CGFloat = expanded ? 4 : 2.8
                let weight: CGFloat = expanded ? 2.7 : 1.8
                let inset = radius + weight
                guard size.width > 2 * inset, size.height > 2 * inset,
                      let low = points.min(), let high = points.max() else { return }
                let step = (size.width - inset * 2) / CGFloat(max(1, points.count - 1))
                let samples = points.enumerated().map { index, value -> CGPoint in
                    let ratio: CGFloat = high == low ? 0.5 : CGFloat(value - low) / CGFloat(high - low)
                    return CGPoint(x: size.width - inset - CGFloat(points.count - 1 - index) * step,
                                   y: inset + (1 - ratio) * (size.height - inset * 2))
                }
                guard let first = samples.first, let end = samples.last else { return }
                // Horizontal tangents stay inside each observed interval; never invent peaks.
                var line = Path()
                line.move(to: first)
                for (a, b) in zip(samples, samples.dropFirst()) {
                    let mid = (a.x + b.x) * 0.5
                    line.addCurve(to: b, control1: CGPoint(x: mid, y: a.y), control2: CGPoint(x: mid, y: b.y))
                }
                let ring = CGRect(x: end.x - radius, y: end.y - radius, width: radius * 2, height: radius * 2)
                var clip = Path(CGRect(origin: .zero, size: size))
                clip.addEllipse(in: ring)
                context.clip(to: clip, style: FillStyle(eoFill: true))
                var area = line
                area.addLine(to: CGPoint(x: end.x, y: size.height))
                area.addLine(to: CGPoint(x: first.x, y: size.height))
                area.closeSubpath()
                let fade = Gradient(colors: [tint.opacity(0.32), tint.opacity(0.02)])
                context.fill(area, with: .linearGradient(fade, startPoint: .zero,
                                                        endPoint: CGPoint(x: 0, y: size.height)))
                context.stroke(line, with: .color(tint), style: StrokeStyle(lineWidth: weight, lineCap: .round))
                // The inner half is clipped, leaving the actual glass visible at the centre.
                context.stroke(Path(ellipseIn: ring), with: .color(tint), lineWidth: weight * 2)
            }
            .widgetAccentable()
            .accessibilityLabel("最近 \(minutes) 分钟并发趋势")
        }
    }
}

// Small widgets have a single tap target, set by widgetURL on the root.
// Larger widgets and the expanded Live Activity also support a dedicated Link.
private struct RefreshControl: View {
    var wholeCard = false
    var showTitle = true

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
        .accessibilityLabel("打开 Sub2Monitor 刷新")
    }

    var body: some View {
        if wholeCard {
            label
        } else {
            Link(destination: refreshURL) { label }
        }
    }
}

private struct MonitorView: View {
    let entry: MonitorEntry
    @Environment(\.widgetFamily) private var family
    @Environment(\.showsWidgetContainerBackground) private var showsBackground
    private var wide: Bool { family == .systemExtraLarge }
    private var small: Bool { family == .systemSmall }
    private var medium: Bool { family == .systemMedium }
    // StandBy removes the widget background. Suppress site labels and
    // amounts there in addition to the system's privacy redaction.
    private var hideAmounts: Bool { entry.hidden || !showsBackground }

    var body: some View {
        Group {
            if let stats = entry.stats {
                if small {
                    VStack(alignment: .leading, spacing: 3) {
                        heading(stats)
                        headline(stats, size: 35)
                        Sparkline(stats: stats)
                        HStack {
                            capacity(stats)
                            Spacer(minLength: 2)
                            if hideAmounts {
                                Text(stats.id == nil ? "\(stats.online)/\(stats.total) 在线" : "\(stats.minutes) 分钟")
                                    .font(.system(size: 10)).foregroundStyle(.secondary)
                            }
                        }
                        if !hideAmounts {
                            Text("今日 \(amount(stats))").font(.system(size: 11, weight: .medium)).monospacedDigit()
                        }
                    }
                } else if stats.id != nil || entry.rows.isEmpty {
                    detail(stats)
                } else if wide {
                    HStack(spacing: 24) {
                        VStack(alignment: .leading, spacing: 14) {
                            heading(stats)
                            headline(stats, size: 50)
                            capacity(stats)
                            Spacer(minLength: 0)
                            metric("今日消费", amount(stats), size: 25)
                            metric("今日 Token", compact(stats.tokens), size: 25)
                        }.frame(maxWidth: 250, alignment: .leading)
                        Divider()
                        siteRows().frame(maxWidth: .infinity)
                    }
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
                    RefreshControl(wholeCard: small)
                }
            }
        }
        .fontDesign(.rounded)
        .lineLimit(1)
        .minimumScaleFactor(0.65)
        .dynamicTypeSize(...DynamicTypeSize.large)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .padding(small || medium ? 12 : 18)
        .privacySensitive()
        .containerBackground(for: .widget) { Crystal(tint: entry.stats?.tint ?? .mint) }
        .widgetURL(refreshURL)
    }

    private func heading(_ stats: WidgetStats) -> some View {
        HStack(spacing: small ? 4 : 6) {
            dot(stats)
            Text(stats.id == nil ? "全站" : (showsBackground ? stats.name ?? "单站" : "单站"))
                .font(.system(size: small ? 14 : 16, weight: .bold))
            if stats.id == nil && !small {
                Text("\(stats.online)/\(stats.total) 在线").font(.caption).foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
            timestamp(stats)
            RefreshControl(wholeCard: small, showTitle: !small)
        }
    }

    private func timestamp(_ stats: WidgetStats) -> some View {
        HStack(spacing: 3) {
            if let date = stats.sampledAt {
                if entry.stale {
                    Text("旧快照").foregroundStyle(.orange)
                } else if !small {
                    Image(systemName: "clock")
                }
                if !small || !entry.stale {
                    if entry.stale && !Calendar.current.isDate(date, inSameDayAs: entry.date) {
                        Text(date.formatted(.dateTime.month(.twoDigits).day(.twoDigits).hour().minute()))
                    } else {
                        Text(date, style: .time).monospacedDigit()
                    }
                }
            } else {
                Text("离线")
            }
        }
        .font(.system(size: small ? 10 : 11, weight: .medium))
        .foregroundStyle(.secondary)
        .layoutPriority(1)
    }

    private func dot(_ stats: WidgetStats) -> some View {
        Circle().fill(stats.tint)
            .frame(width: 8, height: 8)
            .overlay(Circle().stroke(.white.opacity(0.35), lineWidth: 0.75))
            .background(Circle().fill(stats.tint.opacity(0.14)).padding(-3))
            .widgetAccentable()
    }

    private func headline(_ stats: WidgetStats, size: CGFloat) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 5) {
            Text(compact(stats.users))
                .font(.system(size: size, weight: .bold, design: .rounded)).tracking(-0.9)
            Text(stats.online < stats.total && stats.id == nil ? "在线并发" : "并发")
                .font(.system(size: small || medium ? 11 : 13, weight: .medium))
                .foregroundStyle(.secondary)
        }
    }

    private func capacity(_ stats: WidgetStats) -> some View {
        HStack(spacing: 4) {
            Text("可用").foregroundStyle(.secondary)
            Text("\(compact(stats.available)) / \(compact(stats.need))").bold()
                .foregroundStyle(stats.lowCapacity ? Color.red : Color.primary)
        }
        .font(.system(size: medium ? 11 : 13))
        .monospacedDigit()
    }

    private func overview(_ stats: WidgetStats) -> some View {
        VStack(alignment: .leading, spacing: medium ? 3 : 7) {
            if medium {
                HStack(spacing: 6) {
                    Text("全站").font(.system(size: 13, weight: .bold))
                    headline(stats, size: 20)
                    Spacer(minLength: 0)
                    if hideAmounts {
                        Text("\(stats.online)/\(stats.total) 在线").foregroundStyle(.secondary)
                    } else {
                        Text(amount(stats)).bold().monospacedDigit()
                    }
                    timestamp(stats)
                    RefreshControl()
                }.font(.system(size: 11))
            } else {
                heading(stats)
                HStack(alignment: .firstTextBaseline) {
                    headline(stats, size: 39)
                    Spacer(minLength: 0)
                    capacity(stats)
                }
            }
            Divider()
            siteRows()
            if !medium {
                Divider()
                HStack {
                    metric("今日消费", amount(stats))
                    metric("今日 Token", compact(stats.tokens))
                    metric("RPM", compact(stats.rpm))
                }
            }
        }
    }

    private func siteRows() -> some View {
        VStack(spacing: medium ? 1 : 5) {
            ForEach(entry.rows, id: \.id) { site in
                HStack(spacing: medium ? 6 : 10) {
                    HStack(spacing: 6) {
                        dot(site)
                        Text(showsBackground ? site.name ?? "—" : "站点")
                            .font(.system(size: medium ? 12 : 15, weight: .bold))
                    }.frame(width: medium ? 56 : 72, alignment: .leading)
                    Sparkline(stats: site)
                        .frame(maxWidth: .infinity, maxHeight: medium ? 28 : 56)
                    if medium {
                        Text(compact(site.users)).font(.system(size: 15, weight: .bold))
                            .frame(width: 48, alignment: .trailing)
                        capacity(site).frame(width: 80, alignment: .trailing)
                    } else {
                        VStack(alignment: .trailing, spacing: 2) {
                            Text(compact(site.users)).font(.system(size: wide ? 25 : 21, weight: .bold))
                            capacity(site)
                        }.frame(width: 82, alignment: .trailing)
                    }
                }
                .frame(maxHeight: .infinity)
                .accessibilityElement(children: .combine)
            }
        }
    }

    private func amount(_ stats: WidgetStats) -> String {
        if hideAmounts { return "••••" }
        guard let value = stats.today else { return "—" }
        return "$" + value.formatted(.number.precision(.fractionLength(2)))
    }

    private func metric(_ label: String, _ value: String, size: CGFloat = 17) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(entry.stale ? label.replacingOccurrences(of: "今日", with: "当日") : label)
                .font(.system(size: 11, weight: .medium)).foregroundStyle(.secondary)
            Text(value).font(.system(size: size, weight: .bold, design: .rounded))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private func detail(_ stats: WidgetStats) -> some View {
        VStack(alignment: .leading, spacing: medium ? 3 : 9) {
            heading(stats)
            HStack(alignment: .firstTextBaseline) {
                headline(stats, size: medium ? 28 : 43)
                Spacer(minLength: 3)
                if !medium { Text("\(stats.minutes) 分钟趋势").font(.caption).foregroundStyle(.secondary) }
                else if !hideAmounts { Text(amount(stats)).font(.caption.bold()).monospacedDigit() }
                capacity(stats)
            }
            Sparkline(stats: stats, expanded: !medium)
            if !medium {
                Divider()
                HStack {
                    metric("今日消费", amount(stats))
                    metric("今日 Token", compact(stats.tokens))
                    metric("RPM", compact(stats.rpm))
                    metric("TPM", compact(stats.tpm))
                }
                HStack {
                    metric("CPU", stats.cpu.map { compact($0) + "%" } ?? "—")
                    metric("内存", stats.ram.map { compact($0) + "%" } ?? "—")
                    metric("SLA", stats.sla.map { compact($0) + "%" } ?? "—")
                    metric("TTFT", stats.ttft.map { compact($0) + " ms" } ?? "—")
                }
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
        .description("轻点打开应用刷新并发与可用账号。长按编辑，可分别选择站点和隐藏消费金额。")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .systemExtraLarge])
        .contentMarginsDisabled()
    }
}

// Do not read WidgetData here. A Live Activity only receives the public,
// aggregate projection from the app, even if a home widget shows amounts.
private struct LiveSummary: View {
    let context: ActivityViewContext<MonitorActivityAttributes>

    var body: some View {
        let state = context.state
        HStack(spacing: 12) {
            if let stamp = state.sampledAt, !context.isStale {
                reading("在线", "\(state.online)/\(state.total)")
                reading("并发", compact(state.users))
                reading("可用", compact(state.available))
                VStack(alignment: .trailing, spacing: 2) {
                    Sparkline(state: state).frame(height: 25)
                    Text(stamp, style: .time).font(.caption2).foregroundStyle(.secondary)
                }
                .frame(minWidth: 52, maxWidth: 104)
            } else {
                VStack(alignment: .leading, spacing: 4) {
                    if let stamp = state.sampledAt {
                        Text("旧快照 · \(stamp, style: .time)").foregroundStyle(.orange)
                    } else {
                        Text("待同步")
                    }
                    Text("轻点打开应用，获取最新概览").font(.caption).foregroundStyle(.secondary)
                }
                Spacer(minLength: 0)
            }
        }
        .fontDesign(.rounded)
        .monospacedDigit()
        .lineLimit(1)
        .minimumScaleFactor(0.65)
        .dynamicTypeSize(...DynamicTypeSize.large)
    }

    private func reading(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(value).font(.title3.bold())
            Text(label).font(.caption2).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

private struct MonitorLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: MonitorActivityAttributes.self) { context in
            VStack(spacing: 10) {
                HStack {
                    brand
                    Spacer(minLength: 4)
                    RefreshControl()
                }
                LiveSummary(context: context)
            }
            .padding(.horizontal, 18)
            .padding(.vertical, 14)
            .background(
                LinearGradient(colors: [.mint.opacity(0.17), .blue.opacity(0.09), .purple.opacity(0.18)],
                               startPoint: .topLeading, endPoint: .bottomTrailing)
            )
            .foregroundStyle(.white)
            .activityBackgroundTint(Color(red: 0.04, green: 0.08, blue: 0.16).opacity(0.9))
            .activitySystemActionForegroundColor(.white)
            .widgetURL(refreshURL)
        } dynamicIsland: { context in
            let stale = context.isStale || context.state.sampledAt == nil
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    brand
                }
                DynamicIslandExpandedRegion(.trailing) {
                    RefreshControl()
                }
                DynamicIslandExpandedRegion(.bottom) {
                    LiveSummary(context: context).padding(.horizontal, 6)
                }
            } compactLeading: {
                symbol(stale: stale)
            } compactTrailing: {
                if stale {
                    Text(context.state.sampledAt == nil ? "待同步" : "已过期")
                        .font(.caption2).foregroundStyle(.orange)
                } else {
                    Text(compact(context.state.users))
                        .font(.caption.bold()).monospacedDigit()
                        .lineLimit(1).minimumScaleFactor(0.65)
                        .accessibilityLabel("并发 \(compact(context.state.users))")
                }
            } minimal: {
                symbol(stale: stale)
            }
            .widgetURL(refreshURL)
            .keylineTint(stale ? Color.orange : Color.mint)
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

    private func symbol(stale: Bool) -> some View {
        Image(systemName: stale ? "arrow.clockwise" : "waveform.path.ecg")
            .foregroundStyle(stale ? Color.orange : Color.mint)
            .accessibilityLabel(stale ? "打开应用刷新" : "Sub2Monitor")
    }
}

@main
struct MonitorWidgets: WidgetBundle {
    var body: some Widget {
        MonitorWidget()
        MonitorLiveActivity()
    }
}
