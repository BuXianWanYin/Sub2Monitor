import Capacitor
import Foundation
import WidgetKit

@available(iOS 17, *)
@objc(Sub2HomeWidgetPlugin)
final class Sub2HomeWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "Sub2HomeWidgetPlugin"
    let jsName = "Sub2HomeWidget"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "publish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startLive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopLive", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "liveStatus", returnType: CAPPluginReturnPromise)
    ]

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
    private var pending: DispatchWorkItem?
    private var lastIDs = Set<String>()
    private var hadAmounts = false
    private var manualUntil: DispatchTime?

    func manualRefresh() {
        // A cold launch can clear an empty snapshot before the first good poll.
        // Consume this hint only for real data, not for that initial clear.
        manualUntil = .now() + 30
        notifyListeners("manualRefresh", data: [:], retainUntilConsumed: true)
    }

    private func requestReload(for snapshot: WidgetData?) {
        let ids = Set(snapshot?.sites.compactMap(\.id) ?? [])
        let hasAmounts = snapshot?.summary.today != nil || snapshot?.sites.contains { $0.today != nil } == true
        let urgent = snapshot == nil || !lastIDs.isSubset(of: ids) || (hadAmounts && !hasAmounts)
        let manual = snapshot != nil && (manualUntil.map { $0 >= .now() } ?? false)
        if snapshot != nil { manualUntil = nil }
        lastIDs = ids
        hadAmounts = hasAmounts
        reloadQueue.async { [self] in
            if urgent {
                pending?.cancel()
                pending = nil
                nextReload = snapshot == nil ? .now() : .now() + 60
                nextManualReload = snapshot == nil ? .now() : .now() + 15
                WidgetCenter.shared.reloadTimelines(ofKind: WidgetData.kind)
                return
            }
            if manual {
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
            reloadQueue.asyncAfter(deadline: manual ? nextManualReload : nextReload, execute: work)
        }
    }

    private func clear(_ url: URL) throws {
        do {
            try FileManager.default.removeItem(at: url)
            requestReload(for: nil)
        } catch let error as CocoaError where error.code == .fileNoSuchFile {
            // Already cleared; avoid an extra timeline reload.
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
        guard var url = WidgetData.fileURL else {
            if invalid { call.reject("小组件数据无效或已过期。") }
            else if WidgetPolicy.hasExtension { call.resolve() }
            else { call.unavailable("未安装小组件扩展。") }
            return
        }
        do {
            guard let snapshot else {
                try clear(url)
                if invalid { call.reject("小组件数据无效或已过期。") }
                else { call.resolve() }
                return
            }
            guard WidgetPolicy.hasExtension else {
                try clear(url)
                call.unavailable("未安装小组件扩展。")
                return
            }
            // Never persist arbitrary bridge keys, even transiently.
            let data = try JSONEncoder().encode(snapshot)
            try data.write(to: url, options: [.atomic, .completeFileProtection])
            var attributes = URLResourceValues()
            attributes.isExcludedFromBackup = true
            try url.setResourceValues(attributes)
            requestReload(for: snapshot)
            call.resolve()
        } catch {
            try? clear(url)
            call.reject("桌面小组件暂时无法更新。")
        }
    }
}
