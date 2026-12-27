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
    var me: MeResponse?
    var coachGoals: CoachGoalsResponse?
    var coachContext: CoachContextResponse?
    var coachHistory: [CoachAdviceRecord] = []
    var coachMessages: [CoachMessage] = []
    var coachAdvice: CoachAdviceResponse?
    var coachLoading = false
    var aiProviders: [AIProviderStatus] = []
    var aiSecurity: String = ""
    var selectedAIProvider: String?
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
            async let meRes = client.me()
            summary = try await s
            rules = try await r
            notifications = try await n
            accounts = try await a
            providers = try await p
            garminSetup = try await g
            catalog = try await m
            me = try? await meRes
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

    func loadCoach() async {
        do {
            errorMessage = nil
            async let g = client.coachGoals()
            async let c = client.coachContext()
            async let h = client.coachHistory()
            async let msgs = client.coachMessages()
            async let ai = client.aiProviders()
            coachGoals = try await g
            coachContext = try await c
            coachHistory = try await h
            coachMessages = try await msgs
            let aiInfo = try await ai
            aiProviders = aiInfo.providers
            aiSecurity = aiInfo.security
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func saveCoachGoals(_ goals: [String]) async {
        do {
            errorMessage = nil
            statusMessage = nil
            try await client.setCoachGoals(goals)
            statusMessage = "Hedefler kaydedildi."
            await loadCoach()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func askCoach(question: String?) async {
        coachLoading = true
        defer { coachLoading = false }
        do {
            errorMessage = nil
            coachAdvice = try await client.askCoach(question: question)
            await loadCoach()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func sendCoachMessage(_ text: String, provider: String? = nil) async {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        coachLoading = true
        defer { coachLoading = false }
        do {
            errorMessage = nil
            let result = try await client.chat(message: trimmed, provider: provider ?? selectedAIProvider)
            coachMessages.append(result.userMessage)
            coachMessages.append(result.assistantMessage)
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func clearCoachChat() async {
        do {
            errorMessage = nil
            try await client.clearCoachChat()
            coachMessages = []
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func saveAIKey(provider: String, apiKey: String, model: String?) async {
        do {
            errorMessage = nil
            statusMessage = nil
            try await client.saveAIKey(provider: provider, apiKey: apiKey, model: model)
            statusMessage = "AI anahtarı şifreli kaydedildi."
            await loadCoach()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    func removeAIKey(provider: String) async {
        do {
            errorMessage = nil
            try await client.removeAIKey(provider: provider)
            if selectedAIProvider == provider { selectedAIProvider = nil }
            statusMessage = "AI anahtarı kaldırıldı."
            await loadCoach()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
