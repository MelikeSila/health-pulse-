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

    private func request<T: Decodable>(_ path: String, method: String = "GET", body: Data? = nil) async throws -> T {
        guard let url = URL(string: baseURL + path) else { throw APIError.invalidBaseURL }
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        if let body { req.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        let token = apiToken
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

    func health() async throws -> [String: String] { try request("/api/v1/health") }
    func providers() async throws -> [ProviderInfo] { try request("/api/v1/providers") }
    func metrics() async throws -> MetricCatalog { try request("/api/v1/metrics") }
    func accounts() async throws -> [ConnectedAccount] { try request("/api/v1/accounts") }
    func rules() async throws -> [Rule] { try request("/api/v1/rules") }
    func todaySummary() async throws -> DailySummary { try request("/api/v1/summaries/today") }
    func notifications() async throws -> [NotificationRecord] { try request("/api/v1/notifications") }

    func connect(provider: String) async throws -> URL? {
        struct StartResponse: Codable { let authorizationUrl: String }
        let result: StartResponse = try request("/api/v1/oauth/\(provider)/start")
        return URL(string: result.authorizationUrl)
    }

    func setup(provider: String) async throws -> ProviderSetup {
        try request("/api/v1/providers/\(provider)/setup")
    }

    func connectGarmin(apiKey: String) async throws -> ConnectedAccount {
        struct Payload: Encodable { let apiKey: String }
        struct Response: Codable { let account: ConnectedAccount }
        let body = try JSONEncoder().encode(Payload(apiKey: apiKey))
        let result: Response = try request("/api/v1/accounts/garmin/connect", method: "POST", body: body)
        return result.account
    }

    func disconnect(provider: String) async throws {
        let _: [String: Bool] = try request("/api/v1/accounts/\(provider)", method: "DELETE")
    }

    func deleteRule(id: String) async throws {
        let _: [String: Bool] = try request("/api/v1/rules/\(id)", method: "DELETE")
    }

    func setRuleEnabled(id: String, enabled: Bool) async throws -> Rule {
        struct Patch: Encodable { let enabled: Bool }
        let payload = try JSONEncoder().encode(Patch(enabled: enabled))
        return try request("/api/v1/rules/\(id)", method: "PUT", body: payload)
    }
}
