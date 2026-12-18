import Capacitor
import Foundation
import WidgetKit

@available(iOS 17, *)
@objc(Sub2HomeWidgetPlugin)
final class Sub2HomeWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "Sub2HomeWidgetPlugin"
    let jsName = "Sub2HomeWidget"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "publish", returnType: CAPPluginReturnPromise)
    ]

    // Capacitor calls us on its serial bridge queue. Always update the file;
    // coalesce timeline requests separately so foreground polls don't flood WidgetKit.
    private let reloadQueue = DispatchQueue(label: "app.sub2monitor.widget.reload")
    private var nextReload = DispatchTime.now()
    private var pending: DispatchWorkItem?
    private var lastIDs = Set<String>()
    private var hadAmounts = false

    private func requestReload(for snapshot: WidgetData?) {
        let ids = Set(snapshot?.sites.compactMap(\.id) ?? [])
        let hasAmounts = snapshot?.summary.today != nil || snapshot?.sites.contains { $0.today != nil } == true
        let urgent = snapshot == nil || !lastIDs.isSubset(of: ids) || (hadAmounts && !hasAmounts)
        lastIDs = ids
        hadAmounts = hasAmounts
        reloadQueue.async { [self] in
            if urgent {
                pending?.cancel()
                pending = nil
                nextReload = snapshot == nil ? .now() : .now() + 60
                WidgetCenter.shared.reloadTimelines(ofKind: WidgetData.kind)
                return
            }
            guard pending == nil else { return }
            let work = DispatchWorkItem { [weak self] in
                self?.pending = nil
                self?.nextReload = .now() + 60
                WidgetCenter.shared.reloadTimelines(ofKind: WidgetData.kind)
            }
            pending = work
            reloadQueue.asyncAfter(deadline: nextReload, execute: work)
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
        guard var url = WidgetData.fileURL else {
            call.unavailable("小组件共享空间不可用。")
            return
        }
        let payload = call.dictionaryRepresentation
        do {
            if payload.count == 0 {
                try clear(url)
                call.resolve()
                return
            }
            guard let plugins = Bundle.main.builtInPlugInsURL,
                  FileManager.default.fileExists(atPath: plugins.appendingPathComponent("MonitorWidget.appex").path) else {
                call.unavailable("未安装小组件扩展。")
                return
            }
            let now = Date()
            guard JSONSerialization.isValidJSONObject(payload),
                  let input = try? JSONSerialization.data(withJSONObject: payload),
                  let snapshot = WidgetData.decode(input, now: now),
                  let stamp = snapshot.summary.sampledAt,
                  now.timeIntervalSince(stamp) < WidgetData.freshness else {
                try clear(url)
                call.reject("小组件数据无效或已过期。")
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
