import Foundation
import Capacitor

/**
 * Bridge between CallKit/PushKit (AppDelegate) and the web app.
 * JS side: src/lib/native-calls.ts (window.Capacitor.Plugins.NativeCall).
 * Events emitted to JS: "callAnswer", "callReject", "callEnd" with
 * { callId, callerName?, channelId?, video? } payloads.
 */
@objc(NativeCallPlugin)
public class NativeCallPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativeCallPlugin"
    public let jsName = "NativeCall"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getPendingCall", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "reportOutgoingCall", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "endCall", returnType: CAPPluginReturnPromise),
    ]

    override public func load() {
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleCallControl(_:)),
            name: NSNotification.Name("mapstarCallControl"),
            object: nil
        )
    }

    @objc private func handleCallControl(_ note: Notification) {
        let data = note.userInfo as? [String: Any] ?? [:]
        let action = data["action"] as? String ?? ""
        let eventName: String
        switch action {
        case "answer":
            eventName = "callAnswer"
        case "reject":
            eventName = "callReject"
        default:
            eventName = "callEnd"
        }
        notifyListeners(eventName, data: data)
    }

    @objc func getPendingCall(_ call: CAPPluginCall) {
        let pending = UserDefaults.standard.dictionary(forKey: "mapstar_pending_call")
        UserDefaults.standard.removeObject(forKey: "mapstar_pending_call")
        if let pending = pending {
            call.resolve(pending)
        } else {
            call.resolve([:])
        }
    }

    @objc func reportOutgoingCall(_ call: CAPPluginCall) {
        // Outgoing call UI is owned by the web call overlay; the system
        // CallKit outgoing UI is intentionally not duplicated here.
        call.resolve()
    }

    @objc func endCall(_ call: CAPPluginCall) {
        call.resolve()
    }
}
