import UIKit
import Capacitor
import PushKit
import CallKit

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate, PKPushRegistryDelegate, CXProviderDelegate {

    var window: UIWindow?

    private let callController = CXCallController()

    private lazy var provider: CXProvider = {
        let configuration = CXProviderConfiguration(localizedName: "Mapstar")
        configuration.supportsVideo = true
        configuration.maximumCallsPerCallGroup = 1
        configuration.supportedHandleTypes = [.generic]
        return CXProvider(configuration: configuration)
    }()

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // VoIP push registration: wakes the app for incoming calls (PushKit
        // obligation: report the call to CallKit immediately, ~30s window).
        let registry = PKPushRegistry(queue: .main)
        registry.delegate = self
        registry.desiredPushTypes = [.voIP]

        provider.setDelegate(self, queue: .main)
        return true
    }

    // MARK: - PushKit (VoIP pushes)

    func pushRegistry(_ registry: PKPushRegistry, didUpdate pushCredentials: PKPushCredentials, for type: PKPushType) {
        let token = pushCredentials.token.map { String(format: "%02x", $0) }.joined()
        UserDefaults.standard.set(token, forKey: "mapstar_voip_token")
    }

    func pushRegistry(_ registry: PKPushRegistry, didInvalidatePushTokenFor type: PKPushType) {
        UserDefaults.standard.removeObject(forKey: "mapstar_voip_token")
    }

    func pushRegistry(_ registry: PKPushRegistry, didReceiveIncomingPushWith payload: PKPushPayload, withCompletionHandler completion: @escaping () -> Void) {
        let data = payload.dictionaryPayload
        let callId = (data["callId"] as? String) ?? ""
        let callerName = (data["callerName"] as? String) ?? "Mapstar User"
        let channelId = (data["channelId"] as? String) ?? ""
        let videoValue: Any? = data["video"]
        let hasVideo = (videoValue as? Bool) ?? ((videoValue as? String) == "true")

        // Remote dismiss (caller hung up / rejected elsewhere): tear the
        // CallKit call down instead of reporting a new incoming call. PushKit
        // still requires us to report *something* promptly — ending the
        // existing call (or reporting one already ended) satisfies that.
        let pushType = (data["type"] as? String) ?? ""
        if pushType == "DISMISS_CALL" || pushType == "CALL_ENDED" {
            var uuidMap = UserDefaults.standard.dictionary(forKey: "mapstar_call_uuids") as? [String: String] ?? [:]
            if callId.isEmpty {
                for (_, uuidString) in uuidMap {
                    if let uuid = UUID(uuidString: uuidString) {
                        provider.reportCall(with: uuid, endedAt: Date(), reason: .remoteEnded)
                    }
                }
                uuidMap.removeAll()
            } else if let uuidString = uuidMap[callId], let uuid = UUID(uuidString: uuidString) {
                provider.reportCall(with: uuid, endedAt: Date(), reason: .remoteEnded)
                uuidMap.removeValue(forKey: callId)
            }
            UserDefaults.standard.set(uuidMap, forKey: "mapstar_call_uuids")
            if let pending = UserDefaults.standard.dictionary(forKey: "mapstar_pending_call"),
               callId.isEmpty || (pending["callId"] as? String) == callId {
                UserDefaults.standard.removeObject(forKey: "mapstar_pending_call")
            }
            completion()
            return
        }

        guard !callId.isEmpty else {
            completion()
            return
        }

        // Persist the pending call for the JS bridge (NativeCallPlugin.getPendingCall)
        // and remember the CallKit UUID <-> callId mapping.
        var pending: [String: Any] = [
            "callId": callId,
            "callerName": callerName,
            "channelId": channelId,
            "video": hasVideo,
            "autoAnswer": false,
        ]
        UserDefaults.standard.set(pending, forKey: "mapstar_pending_call")

        let uuid = UUID()
        var uuidMap = UserDefaults.standard.dictionary(forKey: "mapstar_call_uuids") as? [String: String] ?? [:]
        uuidMap[callId] = uuid.uuidString
        UserDefaults.standard.set(uuidMap, forKey: "mapstar_call_uuids")

        let update = CXCallUpdate()
        update.localizedCallerName = callerName
        update.hasVideo = hasVideo
        update.remoteHandle = CXHandle(type: .generic, value: callerName)

        provider.reportNewIncomingCall(with: uuid, update: update) { _ in
            completion()
        }
        _ = pending
    }

    // MARK: - CallKit provider delegate

    func providerDidReset(_ provider: CXProvider) {
        // No in-flight actions to clean up in the WebView layer yet.
    }

    func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
        guard let callId = callId(for: action.callUUID) else {
            action.fulfill()
            return
        }
        if var pending = UserDefaults.standard.dictionary(forKey: "mapstar_pending_call"), pending["callId"] as? String == callId {
            pending["autoAnswer"] = true
            pending["answerRequested"] = true
            UserDefaults.standard.set(pending, forKey: "mapstar_pending_call")
            var states = UserDefaults.standard.dictionary(forKey: "mapstar_call_states") as? [String: String] ?? [:]
            states[callId] = "connected"
            UserDefaults.standard.set(states, forKey: "mapstar_call_states")
        }
        NotificationCenter.default.post(
            name: NSNotification.Name("mapstarCallControl"),
            object: nil,
            userInfo: ["action": "answer", "callId": callId]
        )
        action.fulfill()
    }

    func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
        guard let callId = callId(for: action.callUUID) else {
            action.fulfill()
            return
        }
        let states = UserDefaults.standard.dictionary(forKey: "mapstar_call_states") as? [String: String] ?? [:]
        let wasConnected = states[callId] == "connected"
        NotificationCenter.default.post(
            name: NSNotification.Name("mapstarCallControl"),
            object: nil,
            userInfo: ["action": wasConnected ? "end" : "reject", "callId": callId]
        )
        action.fulfill()
    }

    func provider(_ provider: CXProvider, perform action: CXSetHeldCallAction) {
        action.fulfill()
    }

    func provider(_ provider: CXProvider, perform action: CXSetMutedCallAction) {
        action.fulfill()
    }

    func provider(_ provider: CXProvider, timedOutPerforming action: CXCallAction) {
        // System timed out the action; nothing to clean up natively.
    }

    private func callId(for uuid: UUID) -> String? {
        let map = UserDefaults.standard.dictionary(forKey: "mapstar_call_uuids") as? [String: String] ?? [:]
        return map.first(where: { $0.value == uuid.uuidString })?.key
    }

    // MARK: - App lifecycle (Capacitor defaults)

    func applicationWillResignActive(_ application: UIApplication) {
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
    }

    func applicationWillTerminate(_ application: UIApplication) {
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }

}
