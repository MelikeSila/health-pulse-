import Foundation

enum APIError: LocalizedError {
    case invalidBaseURL
    case unauthorized
    case server(Int, String)

    var errorDescription: String? {
        switch self {
        case .invalidBaseURL: return "Invalid server URL"
        case .unauthorized: return "Authentication failed. Check the API token in Settings."
        case let .server(code, message): return "Server error \(code): \(message)"
        }
    }
}

final class APIClient {
    private let keychain = KeychainStore()
    private let baseURLKey = "backend_base_url"
    private let apiTokenKey = "backend_api_token"
    private let sessionTokenKey = "backend_session_token"

    var baseURL: String {
        get { (try? keychain.read(baseURLKey)) ?? "http://127.0.0.1:3000" }
        set { try? keychain.save(newValue, for: baseURLKey) }
    }

    var apiToken: String {
        get { (try? keychain.read(apiTokenKey)) ?? "" }
        set {
            if newValue.isEmpty { keychain.delete(apiTokenKey) }
            else { try? keychain.save(newValue, for: apiTokenKey) }
        }
    }

    var sessionToken: String {
        get { (try? keychain.read(sessionTokenKey)) ?? "" }
        set {
            if newValue.isEmpty { keychain.delete(sessionTokenKey) }
            else { try? keychain.save(newValue, for: sessionTokenKey) }
        }
    }

    private func request<T: Decodable>(_ path: String, method: String = "GET", body: Data? = nil) async throws -> T {
        guard let url = URL(string: baseURL + path) else { throw APIError.invalidBaseURL }
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        if let body { req.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        let token = sessionToken.isEmpty ? apiToken : sessionToken
        if !token.isEmpty { req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        req.httpBody = body

        let (data, response) = try await URLSession.shared.data(for: req)
        guard let http = response as? HTTPURLResponse else { throw APIError.server(0, "Invalid response") }
        if http.statusCode == 401 { throw APIError.unauthorized }
        guard (200..<300).contains(http.statusCode) else {
            if let payload = try? JSONDecoder().decode([String: String].self, from: data),
               let message = payload["message"] {
                throw APIError.server(http.statusCode, message)
            }
            let message = String(data: data, encoding: .utf8) ?? "Unknown error"
            throw APIError.server(http.statusCode, message)
        }
        return try JSONDecoder().decode(T.self, from: data)
    }

    func health() async throws -> [String: String] { try await request("/api/v1/health") }
    func providers() async throws -> [ProviderInfo] { try await request("/api/v1/providers") }
    func metrics() async throws -> MetricCatalog { try await request("/api/v1/metrics") }
    func accounts() async throws -> [ConnectedAccount] { try await request("/api/v1/accounts") }
    func rules() async throws -> [Rule] { try await request("/api/v1/rules") }
    func todaySummary() async throws -> DailySummary { try await request("/api/v1/summaries/today") }
    func notifications() async throws -> [NotificationRecord] { try await request("/api/v1/notifications") }
    func me() async throws -> MeResponse { try await request("/api/v1/me") }

    func googleStart(redirect: String) async throws -> URL? {
        struct StartResponse: Codable { let authorizationUrl: String }
        let encoded = redirect.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? redirect
        let result: StartResponse = try await request("/api/v1/auth/google/start?redirect=\(encoded)")
        return URL(string: result.authorizationUrl)
    }

    func saveProfile(name: String, email: String) async throws -> String {
        struct Payload: Encodable { let name: String; let email: String }
        struct Response: Decodable { let sessionToken: String }
        let body = try JSONEncoder().encode(Payload(name: name, email: email))
        let result: Response = try await request("/api/v1/me", method: "PUT", body: body)
        return result.sessionToken
    }

    func logout() async throws {
        struct Resp: Decodable { let signedOut: Bool }
        let _: Resp = try await request("/api/v1/auth/logout", method: "POST")
    }

    func connect(provider: String) async throws -> URL? {
        struct StartResponse: Codable { let authorizationUrl: String }
        let result: StartResponse = try await request("/api/v1/oauth/\(provider)/start")
        return URL(string: result.authorizationUrl)
    }

    func setup(provider: String) async throws -> ProviderSetup {
        try await request("/api/v1/providers/\(provider)/setup")
    }

    func connectGarmin(apiKey: String) async throws -> ConnectedAccount {
        struct Payload: Encodable { let apiKey: String }
        struct Response: Codable { let account: ConnectedAccount }
        let body = try JSONEncoder().encode(Payload(apiKey: apiKey))
        let result: Response = try await request("/api/v1/accounts/garmin/connect", method: "POST", body: body)
        return result.account
    }

    func disconnect(provider: String) async throws {
        let _: [String: Bool] = try await request("/api/v1/accounts/\(provider)", method: "DELETE")
    }

    func deleteRule(id: String) async throws {
        let _: [String: Bool] = try await request("/api/v1/rules/\(id)", method: "DELETE")
    }

    func setRuleEnabled(id: String, enabled: Bool) async throws -> Rule {
        struct Patch: Encodable { let enabled: Bool }
        let payload = try JSONEncoder().encode(Patch(enabled: enabled))
        return try await request("/api/v1/rules/\(id)", method: "PUT", body: payload)
    }

    func coachGoals() async throws -> CoachGoalsResponse {
        try await request("/api/v1/coach/goals")
    }

    func setCoachGoals(_ goals: [String]) async throws {
        struct Payload: Encodable { let goals: [String] }
        struct Resp: Decodable { let goals: [String] }
        let _: Resp = try await request("/api/v1/coach/goals", method: "PUT", body: try JSONEncoder().encode(Payload(goals: goals)))
    }

    func coachContext() async throws -> CoachContextResponse {
        try await request("/api/v1/coach/context")
    }

    func coachHistory() async throws -> [CoachAdviceRecord] {
        struct Resp: Decodable { let history: [CoachAdviceRecord] }
        let result: Resp = try await request("/api/v1/coach/advice")
        return result.history
    }

    func askCoach(question: String?) async throws -> CoachAdviceResponse {
        struct Payload: Encodable { let question: String? }
        let body = try JSONEncoder().encode(Payload(question: question))
        return try await request("/api/v1/coach/advice", method: "POST", body: body)
    }

    func coachMessages() async throws -> [CoachMessage] {
        struct Resp: Decodable { let messages: [CoachMessage] }
        let result: Resp = try await request("/api/v1/coach/messages")
        return result.messages
    }

    func chat(message: String, provider: String? = nil) async throws -> CoachChatResponse {
        struct Payload: Encodable { let message: String; let provider: String? }
        let body = try JSONEncoder().encode(Payload(message: message, provider: provider))
        return try await request("/api/v1/coach/chat", method: "POST", body: body)
    }

    func clearCoachChat() async throws {
        struct Resp: Decodable { let cleared: Bool }
        let _: Resp = try await request("/api/v1/coach/messages", method: "DELETE")
    }

    func aiProviders() async throws -> AIProvidersResponse {
        try await request("/api/v1/settings/ai-providers")
    }

    func saveAIKey(provider: String, apiKey: String, model: String?) async throws {
        struct Payload: Encodable { let apiKey: String; let model: String? }
        struct Resp: Decodable { let provider: AIProviderStatus }
        let _: Resp = try await request("/api/v1/settings/ai-providers/\(provider)", method: "PUT", body: try JSONEncoder().encode(Payload(apiKey: apiKey, model: model)))
    }

    func removeAIKey(provider: String) async throws {
        struct Resp: Decodable { let removed: Bool }
        let _: Resp = try await request("/api/v1/settings/ai-providers/\(provider)", method: "DELETE")
    }
}
