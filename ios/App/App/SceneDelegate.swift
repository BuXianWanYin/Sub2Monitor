import UIKit
import Capacitor

final class MonitorBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        if #available(iOS 17, *) {
            bridge?.registerPluginInstance(Sub2HomeWidgetPlugin())
        }
    }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = MonitorBridgeViewController()
        window?.makeKeyAndVisible()

        handleWidgetTap(connectionOptions.urlContexts)
        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        handleWidgetTap(URLContexts)
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    @MainActor private func handleWidgetTap(_ contexts: Set<UIOpenURLContext>) {
        guard #available(iOS 17, *),
              let url = contexts.map({ $0.url }).first(where: {
                  WidgetPolicy.isManualRefresh($0) || WidgetSiteRoute.siteID($0) != nil
              }) else { return }
        WidgetTapInbox.receive(url)
        guard let controller = window?.rootViewController as? MonitorBridgeViewController else { return }
        // The cold launch can precede both bridge setup and JS listener registration.
        controller.loadViewIfNeeded()
        guard let bridge = controller.bridge as? CapacitorBridge,
              let plugin = bridge.plugin(withName: "Sub2HomeWidget") as? Sub2HomeWidgetPlugin else { return }
        bridge.dispatchQueue.async { plugin.signalTap() }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
