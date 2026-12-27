import Foundation

enum MetricKey: String, Codable, CaseIterable, Identifiable {
    case caloriesIn = "calories_in"
    case caloriesGoal = "calories_goal"
    case caloriesBurned = "calories_burned"
    case fatBurnedGrams = "fat_burned_grams"
    case proteinGrams = "protein_grams"
    case carbsGrams = "carbs_grams"
    case fatGrams = "fat_grams"
    case waterMl = "water_ml"
    case steps = "steps"
    case stepsGoal = "steps_goal"
    case activeMinutes = "active_minutes"
    case restingHr = "resting_hr"
    case sleepMinutes = "sleep_minutes"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .caloriesIn: return "Calories eaten"
        case .caloriesGoal: return "Calorie goal"
        case .caloriesBurned: return "Calories burned"
        case .fatBurnedGrams: return "Fat burned (g)"
        case .proteinGrams: return "Protein (g)"
        case .carbsGrams: return "Carbs (g)"
        case .fatGrams: return "Fat (g)"
        case .waterMl: return "Water (ml)"
        case .steps: return "Steps"
        case .stepsGoal: return "Steps goal"
        case .activeMinutes: return "Active minutes"
        case .restingHr: return "Resting HR"
        case .sleepMinutes: return "Sleep (min)"
        }
    }
}

struct MetricValue: Codable, Identifiable {
    let key: MetricKey
    let value: Double
    let unit: String
    let provider: String
    let updatedAt: String

    var id: String { "\(provider)-\(key.rawValue)" }
}

struct DailySummary: Codable {
    let date: String
    let timezone: String
    let metrics: [String: MetricValue]
    let sources: [String]
}

struct ConnectedAccount: Codable, Identifiable {
    let id: String
    let provider: String
    let displayName: String?
    let status: String
    let connectedAt: String
}

struct ProviderInfo: Codable, Identifiable {
    let id: String
    let displayName: String
    let supportedMetrics: [String]
    let mode: String
}

struct MetricMeta: Codable, Identifiable {
    let key: String
    let label: String
    let group: String
    let unit: String
    var id: String { key }
}

struct GoalPair: Codable, Identifiable {
    let metric: String
    let goal: String
    let label: String
    var id: String { metric }
}

struct MetricCatalog: Codable {
    let metrics: [MetricMeta]
    let goalPairs: [GoalPair]
}

struct UserProfile: Codable {
    let name: String?
    let email: String?
    let avatarUrl: String?
    let provider: String?
    let providerSubject: String?
    let updatedAt: String?
}

struct MeResponse: Codable {
    let signedIn: Bool
    let profile: UserProfile?
    let sessionValid: Bool
    let googleConfigured: Bool
}

struct ProviderSetup: Codable {
    let providerId: String
    let displayName: String
    let mode: String
    let keyPageUrl: String?
    let steps: [String]
    let note: String?
    let connected: Bool
    let accountStatus: String?
}

enum ComparisonOperator: String, Codable, CaseIterable {
    case gt, gte, lt, lte, eq
}

indirect enum Condition: Codable {
    case metric(metric: MetricKey, comparison: ComparisonOperator, value: Double)
    case goalPercentage(metric: MetricKey, goalMetric: MetricKey, comparison: ComparisonOperator, percent: Double)
    case and([Condition])
    case or([Condition])
    case not(Condition)

    private enum CodingKeys: String, CodingKey {
        case type, metric, comparison = "operator", value, goalMetric, percent, conditions, condition
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let type = try container.decode(String.self, forKey: .type)
        switch type {
        case "metric":
            self = .metric(
                metric: try container.decode(MetricKey.self, forKey: .metric),
                comparison: try container.decode(ComparisonOperator.self, forKey: .comparison),
                value: try container.decode(Double.self, forKey: .value)
            )
        case "goal_percentage":
            self = .goalPercentage(
                metric: try container.decode(MetricKey.self, forKey: .metric),
                goalMetric: try container.decode(MetricKey.self, forKey: .goalMetric),
                comparison: try container.decode(ComparisonOperator.self, forKey: .comparison),
                percent: try container.decode(Double.self, forKey: .percent)
            )
        case "and":
            self = .and(try container.decode([Condition].self, forKey: .conditions))
        case "or":
            self = .or(try container.decode([Condition].self, forKey: .conditions))
        case "not":
            self = .not(try container.decode(Condition.self, forKey: .condition))
        default:
            throw DecodingError.dataCorruptedError(forKey: .type, in: container, debugDescription: "Unknown condition type \(type)")
        }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        switch self {
        case let .metric(metric, op, value):
            try container.encode("metric", forKey: .type)
            try container.encode(metric, forKey: .metric)
            try container.encode(op, forKey: .comparison)
            try container.encode(value, forKey: .value)
        case let .goalPercentage(metric, goalMetric, op, percent):
            try container.encode("goal_percentage", forKey: .type)
            try container.encode(metric, forKey: .metric)
            try container.encode(goalMetric, forKey: .goalMetric)
            try container.encode(op, forKey: .comparison)
            try container.encode(percent, forKey: .percent)
        case let .and(conditions):
            try container.encode("and", forKey: .type)
            try container.encode(conditions, forKey: .conditions)
        case let .or(conditions):
            try container.encode("or", forKey: .type)
            try container.encode(conditions, forKey: .conditions)
        case let .not(condition):
            try container.encode("not", forKey: .type)
            try container.encode(condition, forKey: .condition)
        }
    }
}

enum Trigger: Codable {
    case schedule(time: String, daysOfWeek: [Int]?)
    case condition(Condition)

    private enum CodingKeys: String, CodingKey {
        case type, time, daysOfWeek, condition
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let type = try container.decode(String.self, forKey: .type)
        switch type {
        case "schedule":
            self = .schedule(
                time: try container.decode(String.self, forKey: .time),
                daysOfWeek: try container.decodeIfPresent([Int].self, forKey: .daysOfWeek)
            )
        case "condition":
            self = .condition(try container.decode(Condition.self, forKey: .condition))
        default:
            throw DecodingError.dataCorruptedError(forKey: .type, in: container, debugDescription: "Unknown trigger type \(type)")
        }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        switch self {
        case let .schedule(time, daysOfWeek):
            try container.encode("schedule", forKey: .type)
            try container.encode(time, forKey: .time)
            try container.encodeIfPresent(daysOfWeek, forKey: .daysOfWeek)
        case let .condition(condition):
            try container.encode("condition", forKey: .type)
            try container.encode(condition, forKey: .condition)
        }
    }
}

enum NotificationChannel: String, Codable, CaseIterable {
    case inApp = "in_app"
    case pushIos = "push_ios"
    case pushDesktop = "push_desktop"
}

struct Rule: Codable, Identifiable {
    let id: String
    let name: String
    let enabled: Bool
    let trigger: Trigger
    let title: String
    let message: String
    let channels: [NotificationChannel]
    let cooldownMinutes: Int
    let lastFiredAt: String?
    let createdAt: String
    let updatedAt: String
}

struct NotificationRecord: Codable, Identifiable {
    let id: String
    let ruleId: String
    let title: String
    let body: String
    let channels: [NotificationChannel]
    let status: String
    let createdAt: String
    let sentAt: String?
    let error: String?
}

struct GoalOption: Codable, Identifiable {
    let id: String
    let label: String
    let description: String
}

struct AIProviderStatus: Codable, Identifiable {
    let provider: String
    let label: String
    let configured: Bool
    let model: String
    let defaultModel: String
    let baseUrl: String
    let keyPageUrl: String
    let keyHint: String?
    let updatedAt: String?
    var id: String { provider }
}

struct AIProvidersResponse: Codable {
    let providers: [AIProviderStatus]
    let security: String
}

struct CoachGoalsResponse: Codable {
    let goals: [GoalOption]
    let selected: [String]
    let providers: [AIProviderStatus]
}

struct GarminActivity: Codable, Identifiable {
    let id: String
    let name: String
    let type: String
    let startTime: String?
    let durationSeconds: Double?
    let distanceMeters: Double?
    let calories: Double?
    let avgHeartRate: Double?
}

struct GarminWorkout: Codable, Identifiable {
    let id: String
    let name: String
    let type: String?
    let description: String?
}

struct CoachContextResponse: Codable {
    let garminConnected: Bool
    let activities: [GarminActivity]
    let workouts: [GarminWorkout]
    let summary: DailySummary?
    let goals: [String]
    let providers: [AIProviderStatus]
    let goalOptions: [GoalOption]
}

struct CoachAdviceRecord: Codable, Identifiable {
    let id: String
    let goals: [String]
    let mode: String
    let advice: String
    let createdAt: String
}

struct CoachAdviceResponse: Codable {
    let mode: String
    let advice: String
    let record: CoachAdviceRecord
    let activityCount: Int
    let workoutCount: Int
    let garminConnected: Bool
}

struct CoachMessage: Codable, Identifiable {
    let id: String
    let role: String
    let content: String
    let mode: String?
    let provider: String?
    let createdAt: String
}

struct CoachChatResponse: Codable {
    let userMessage: CoachMessage
    let assistantMessage: CoachMessage
    let mode: String
    let provider: String
    let model: String
    let activityCount: Int
    let workoutCount: Int
    let garminConnected: Bool
}
