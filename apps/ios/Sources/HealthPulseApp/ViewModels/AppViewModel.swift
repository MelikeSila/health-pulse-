import Foundation
import Observation

@MainActor
@Observable
final class AppViewModel {
    let client = APIClient()
    var summary: DailySummary?
    var rules: [Rule] = []
    var notifications: [NotificationRecord] = []
    var accounts: [ConnectedAccount] = []
    var providers: [ProviderInfo] = []
    var catalog: MetricCatalog?
    var garminSetup: ProviderSetup?
    var errorMessage: String?
    var statusMessage: String?

    func load() async {
        do {
            errorMessage = nil
            async let s = client.todaySummary()
            async let r = client.rules()
            async let n = client.notifications()
            async let a = client.accounts()
            async let p = client.providers()
            async let g = client.setup(provider: "garmin")
            async let m = client.metrics()
            summary = try await s
            rules = try await r
            notifications = try await n
            accounts = try await a
            providers = try await p
            garminSetup = try await g
            catalog = try await m
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func connectGarmin(apiKey: String) async -> Bool {
        do {
            errorMessage = nil
            statusMessage = nil
            _ = try await client.connectGarmin(apiKey: apiKey)
            statusMessage = "Garmin Connect is connected."
            await load()
            return true
        } catch {
            errorMessage = error.localizedDescription
            return false
        }
    }

    func disconnect(provider: String) async {
        do {
            errorMessage = nil
            statusMessage = nil
            try await client.disconnect(provider: provider)
            statusMessage = "\(provider) disconnected."
            await load()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func toggle(rule: Rule) async {
        do {
            _ = try await client.setRuleEnabled(id: rule.id, enabled: !rule.enabled)
            await load()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func delete(rule: Rule) async {
        do {
            try await client.deleteRule(id: rule.id)
            await load()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
