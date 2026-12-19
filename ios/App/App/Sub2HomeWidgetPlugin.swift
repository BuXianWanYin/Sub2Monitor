import Capacitor
import Foundation
import WidgetKit

// A scene URL can arrive before the bridge exists. Keep just the most recent
// tap, in memory, until the current web view is ready to claim it once.
@MainActor
enum WidgetTapInbox {
    private static var pending: (URL, DispatchTime)?
    static func receive(_ url: URL) {
        pending = (url, .now() + 30)
    }
    static func take() -> URL? {
        defer { pending = nil }
        guard let (url, until) = pending, until >= .now() else { return nil }
        return url
    }
}

@available(iOS 17, *)
@objc(Sub2HomeWidgetPlugin)
final class Sub2HomeWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "Sub2HomeWidgetPlugin"
    let jsName = "Sub2HomeWidget"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "syncRefreshSites", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setRefreshKey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "widgetTrendCache", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takeWidgetTap", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "publish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startLive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopLive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "liveStatus", returnType: CAPPluginReturnPromise)
    ]

    @objc func syncRefreshSites(_ call: CAPPluginCall) {
        do {
            let data = try JSONSerialization.data(withJSONObject: call.dictionaryRepresentation)
            let old = WidgetLocalRefresh.showsAmounts
            let paused = WidgetLocalRefresh.suspended
            let previous = WidgetLocalRefresh.authorizedIDs
            let ids = try WidgetLocalRefresh.sync(data)
            if old != WidgetLocalRefresh.showsAmounts || previous != Set(ids) || paused != WidgetLocalRefresh.suspended {
                WidgetCenter.shared.reloadTimelines(ofKind: WidgetData.kind)
            }
            call.resolve(["ids": ids])
        } catch {
            call.reject("无法同步小组件站点，请解锁后检查共享空间。")
        }
    }

    @objc func setRefreshKey(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let url = call.getString("url"),
              let key = call.getString("key") else {
            call.reject("请确认站点及独立只读授权。")
            return
        }
        do {
            let ids = try WidgetLocalRefresh.setKey(id: id, url: url, key: key)
            WidgetCenter.shared.reloadTimelines(ofKind: WidgetData.kind)
            call.resolve(["ids": ids])
        } catch WidgetLocalRefresh.Failure.invalid {
            call.reject("请检查站点与受限管理 Key，最多授权三个站点。")
        } catch {
            call.reject("请解锁并检查共享钥匙串权限。")
        }
    }

    @objc func widgetTrendCache(_ call: CAPPluginCall) {
        call.resolve(["samples": WidgetLocalRefresh.samples()])
    }

    @objc func liveStatus(_ call: CAPPluginCall) {
        LiveMonitor.perform { call.resolve($0.status) }
    }

    @objc func startLive(_ call: CAPPluginCall) {
        LiveMonitor.perform { monitor in
            do {
                try monitor.start()
                call.resolve(monitor.status)
            } catch {
                call.reject("实时活动启动失败，请检查系统设置、设备支持和扩展签名。")
            }
        }
    }

    @objc func stopLive(_ call: CAPPluginCall) {
        LiveMonitor.perform { monitor in
            await monitor.stop()
            call.resolve(monitor.status)
        }
    }

    // Capacitor calls us on its serial bridge queue. Always update the file;
    // coalesce timeline requests separately so foreground polls don't flood WidgetKit.
    private let reloadQueue = DispatchQueue(label: "app.sub2monitor.widget.reload")
    private var nextReload = DispatchTime.now()
    private var nextManualReload = DispatchTime.now()
    private var nextFirstLine = DispatchTime.now()
    private var pending: DispatchWorkItem?
    private var lastIDs = Set<String>()
    private var hadAmounts = false
    private var trends = WidgetTrendReadiness()
    private var manualUntil: DispatchTime?

    func signalTap() {
        notifyListeners("widgetTap", data: [:], retainUntilConsumed: true)
    }

    @objc func takeWidgetTap(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self, let url = WidgetTapInbox.take() else { call.resolve(); return }
            if let id = WidgetSiteRoute.siteID(url) {
                call.resolve(["action": "site", "id": id])
            } else if WidgetPolicy.isManualRefresh(url) {
                let until = DispatchTime.now() + 30
                self.reloadQueue.async { [weak self] in self?.manualUntil = until }
                call.resolve(["action": "refresh"])
            } else {
                call.resolve()
            }
        }
    }

    private func requestReload(for snapshot: WidgetData?) {
        let ids = Set(snapshot?.sites.compactMap(\.id) ?? [])
        let hasAmounts = snapshot?.summary.today != nil || snapshot?.summary.lifetime != nil ||
            snapshot?.sites.contains { $0.today != nil || $0.lifetime != nil } == true
        let cleared = snapshot == nil
        let urgent = cleared || !lastIDs.isSubset(of: ids) || (hadAmounts && !hasAmounts)
        let firstLine = trends.update(snapshot)
        lastIDs = ids
        hadAmounts = hasAmounts
        reloadQueue.async { [self] in
            let manual = !cleared && (manualUntil.map { $0 >= .now() } ?? false)
            if !cleared { manualUntil = nil }
            // A foreground sample can arrive just before iOS suspends us.
            // Request the first drawable line immediately, independently of
            // the prior single-dot refresh, then coalesce further transitions.
            let promote = firstLine && DispatchTime.now() >= nextFirstLine
            if promote { nextFirstLine = .now() + 15 }
            if urgent || promote {
                pending?.cancel()
                pending = nil
                nextReload = cleared ? .now() : .now() + 60
                nextManualReload = cleared ? .now() : .now() + 15
                WidgetCenter.shared.reloadTimelines(ofKind: WidgetData.kind)
                return
            }
            // Promote a queued ordinary reload without creating another timer.
            // A second site may become ready during the first-line cooldown.
            let fast = manual || firstLine
            if fast {
                pending?.cancel()
            } else if pending != nil {
                return
            }
            let work = DispatchWorkItem { [weak self] in
                self?.pending = nil
                self?.nextReload = .now() + 60
                self?.nextManualReload = .now() + 15
                WidgetCenter.shared.reloadTimelines(ofKind: WidgetData.kind)
            }
            pending = work
            reloadQueue.asyncAfter(deadline: fast ? nextManualReload : nextReload, execute: work)
        }
    }

    private func clear() throws {
        if try WidgetLocalRefresh.publish(nil) {
            requestReload(for: nil)
        }
    }

    @objc func publish(_ call: CAPPluginCall) {
        let payload = call.dictionaryRepresentation
        let now = Date()
        var snapshot: WidgetData?
        if payload.count > 0, JSONSerialization.isValidJSONObject(payload),
           let input = try? JSONSerialization.data(withJSONObject: payload),
           let decoded = WidgetData.decode(input, now: now),
           WidgetPolicy.isFresh(decoded.summary.sampledAt, now: now) {
            snapshot = decoded
        }
        // Submit only aggregate counters to ActivityKit. This path is independent
        // of the group file and must clear stale metrics even when disk I/O fails.
        let state = MonitorActivityAttributes.ContentState(snapshot?.summary)
        LiveMonitor.perform { await $0.publish(state) }
        let invalid = payload.count > 0 && snapshot == nil
        guard WidgetData.fileURL != nil else {
            if invalid { call.reject("小组件数据无效或已过期。") }
            else if WidgetPolicy.hasExtension { call.resolve() }
            else { call.unavailable("未安装小组件扩展。") }
            return
        }
        do {
            guard let snapshot else {
                try clear()
                if invalid { call.reject("小组件数据无效或已过期。") }
                else { call.resolve() }
                return
            }
            guard WidgetPolicy.hasExtension else {
                try clear()
                call.unavailable("未安装小组件扩展。")
                return
            }
            // Never persist arbitrary bridge keys, even transiently.
            guard try WidgetLocalRefresh.publish(snapshot) else {
                call.reject("小组件已暂停同步。")
                return
            }
            requestReload(for: snapshot)
            call.resolve()
        } catch {
            try? clear()
            call.reject("桌面小组件暂时无法更新。")
        }
    }
}
