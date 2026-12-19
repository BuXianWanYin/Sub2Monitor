import Foundation

// This part is exercised by the macOS host tests without a device or App Group.
enum WidgetPolicy {
    static func isManualRefresh(_ url: URL) -> Bool {
        url.absoluteString == "sub2monitor://refresh"
    }

    static func isFresh(_ stamp: Date?, now: Date = .now) -> Bool {
        guard let stamp else { return false }
        let age = now.timeIntervalSince(stamp)
        return age >= -5 && age < WidgetData.freshness
    }
}

// The bridge already supplies unpadded samples. Equal values can be two real
// measurements. Track readiness, not changes in values or station ordering.
struct WidgetTrendReadiness {
    private var summaryReady = false
    private var readySites = Set<String>()

    mutating func update(_ snapshot: WidgetData?, now: Date = .now) -> Bool {
        guard let snapshot else {
            self = WidgetTrendReadiness()
            return false
        }
        func ready(_ stats: WidgetStats) -> Bool {
            stats.online > 0 && stats.points.count >= 2 &&
                WidgetPolicy.isFresh(stats.sampledAt, now: now)
        }
        let summary = ready(snapshot.summary)
        var sites = Set<String>()
        for site in snapshot.sites where ready(site) {
            if let id = site.id { sites.insert(id) }
        }
        // A first snapshot restored from history may already have a line.
        let appeared = (summary && !summaryReady) || !sites.isSubset(of: readySites)
        summaryReady = summary
        readySites = sites
        return appeared
    }
}

#if os(iOS)
import ActivityKit
import UIKit

@available(iOS 17, *)
@MainActor
final class LiveMonitor {
    private typealias Monitor = Activity<MonitorActivityAttributes>
    typealias State = MonitorActivityAttributes.ContentState
    private static let shared = LiveMonitor()
    private var tail: Task<Void, Never>?
    private var latest = State(nil)
    private var nextUpdate = DispatchTime.now()
    private var pending: DispatchWorkItem?

    // Keep start, publish and end in order, including across ActivityKit awaits.
    // A delayed update never starts an activity or replays a captured old sample.
    nonisolated static func perform(_ work: @escaping @MainActor (LiveMonitor) async -> Void) {
        DispatchQueue.main.async {
            let previous = shared.tail
            shared.tail = Task { @MainActor in
                await previous?.value
                await work(shared)
            }
        }
    }

    private var active: [Monitor] {
        Monitor.activities.filter { $0.activityState == .active || $0.activityState == .stale }
    }

    private var enabled: Bool {
        WidgetPolicy.hasExtension && ActivityAuthorizationInfo().areActivitiesEnabled
    }

    var status: [String: Bool] {
        ["running": !active.isEmpty, "supported": enabled,
         "shared": WidgetPolicy.hasExtension && WidgetData.fileURL != nil]
    }

    private var content: ActivityContent<State> {
        // Recheck the original sample time after suspension or a delayed update.
        let state = WidgetPolicy.isFresh(latest.sampledAt) ? latest : State(nil)
        return ActivityContent(state: state,
                               staleDate: state.sampledAt?.addingTimeInterval(WidgetData.freshness))
    }

    func start() throws {
        guard enabled, active.isEmpty, UIApplication.shared.applicationState == .active else { return }
        _ = try Monitor.request(attributes: MonitorActivityAttributes(), content: content, pushType: nil)
    }

    func stop() async {
        pending?.cancel()
        pending = nil
        nextUpdate = .now()
        for activity in Monitor.activities {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }

    func publish(_ state: State) async {
        latest = state
        // ActivityKit receives only the aggregate projection. A billing-only
        // update has no visible delta on either the Island or the Lock Screen.
        // Cancel any older queued sample if this one already matches the host.
        let visible = active
        guard !visible.isEmpty, visible.contains(where: { $0.content.state != state }) else {
            pending?.cancel()
            pending = nil
            return
        }
        if state.sampledAt == nil || DispatchTime.now() >= nextUpdate {
            await flush()
        } else if pending == nil {
            let work = DispatchWorkItem {
                LiveMonitor.perform { await $0.flush() }
            }
            pending = work
            DispatchQueue.main.asyncAfter(deadline: nextUpdate, execute: work)
        }
    }

    private func flush() async {
        pending?.cancel()
        pending = nil
        let update = content
        nextUpdate = update.state.sampledAt == nil ? .now() : .now() + 15
        for activity in active where activity.content.state != update.state {
            await activity.update(update)
        }
    }
}

extension WidgetPolicy {
    static var hasExtension: Bool {
        guard let plugins = Bundle.main.builtInPlugInsURL else { return false }
        return FileManager.default.fileExists(atPath: plugins.appendingPathComponent("MonitorWidget.appex").path)
    }
}
#endif
