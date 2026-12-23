import SwiftUI

@main
struct HealthPulseApp: App {
    @State private var model = AppViewModel()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(model)
        }
    }
}

struct ContentView: View {
    @Environment(AppViewModel.self) private var model
    @State private var selection: Tab = .today

    enum Tab: String, CaseIterable {
        case today = "Today"
        case rules = "Rules"
        case activity = "Activity"
        case settings = "Settings"
    }

    var body: some View {
        TabView(selection: $selection) {
            TodayView().tabItem { Label("Today", systemImage: "heart.text.square") }.tag(Tab.today)
            RulesView().tabItem { Label("Rules", systemImage: "bell.badge") }.tag(Tab.rules)
            NotificationsView().tabItem { Label("Activity", systemImage: "clock.arrow.circlepath") }.tag(Tab.activity)
            SettingsView().tabItem { Label("Settings", systemImage: "gear") }.tag(Tab.settings)
        }
        .task { await model.load() }
    }
}

struct TodayView: View {
    @Environment(AppViewModel.self) private var model

    private func format(_ value: Double, unit: String) -> String {
        if unit == "min" && value >= 60 {
            let hours = Int(value / 60)
            let minutes = Int((value.truncatingRemainder(dividingBy: 60)).rounded())
            return "\(hours)h \(minutes)m"
        }
        let rounded = (value * 10).rounded() / 10
        let number = rounded == rounded.rounded() ? String(Int(rounded)) : String(format: "%.1f", rounded)
        return unit == "steps" ? number : "\(number) \(unit)"
    }

    var body: some View {
        NavigationStack {
            List {
                if let summary = model.summary, let catalog = model.catalog {
                    Section("Progress · \(summary.date)") {
                        ForEach(catalog.goalPairs) { pair in
                            if let actual = summary.metrics[pair.metric],
                               let goal = summary.metrics[pair.goal], goal.value > 0 {
                                let fraction = min(1, actual.value / goal.value)
                                VStack(alignment: .leading, spacing: 6) {
                                    HStack {
                                        Text(pair.label)
                                        Spacer()
                                        Text("\(Int(fraction * 100))%")
                                            .foregroundStyle(.secondary)
                                    }
                                    ProgressView(value: fraction)
                                    Text("\(format(actual.value, unit: actual.unit)) / \(format(goal.value, unit: goal.unit))")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                .padding(.vertical, 4)
                            }
                        }
                    }

                    ForEach(["activity", "nutrition", "body"], id: \.self) { group in
                        let items = catalog.metrics.filter { $0.group == group && summary.metrics[$0.key] != nil }
                        if !items.isEmpty {
                            Section(group.capitalized) {
                                ForEach(items) { meta in
                                    if let metric = summary.metrics[meta.key] {
                                        HStack {
                                            Text(meta.label)
                                            Spacer()
                                            VStack(alignment: .trailing) {
                                                Text(format(metric.value, unit: metric.unit))
                                                    .fontWeight(.semibold)
                                                Text(metric.provider)
                                                    .font(.caption2)
                                                    .foregroundStyle(.secondary)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                Section("Connected apps") {
                    ForEach(model.accounts) { account in
                        HStack {
                            Text(account.displayName ?? account.provider)
                            Spacer()
                            Text(account.status).foregroundStyle(.secondary)
                        }
                    }
                }
            }
            .navigationTitle("Health Pulse")
            .refreshable { await model.load() }
        }
    }
}

struct RulesView: View {
    @Environment(AppViewModel.self) private var model

    var body: some View {
        NavigationStack {
            List {
                ForEach(model.rules) { rule in
                    HStack {
                        VStack(alignment: .leading) {
                            Text(rule.name).font(.headline)
                            Text(rule.title).font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        Toggle("", isOn: Binding(
                            get: { rule.enabled },
                            set: { _ in Task { await model.toggle(rule: rule) } }
                        ))
                    }
                    .swipeActions {
                        Button(role: .destructive) { Task { await model.delete(rule: rule) } } label: {
                            Label("Delete", systemImage: "trash")
                        }
                    }
                }
            }
            .navigationTitle("Notification Rules")
            .refreshable { await model.load() }
        }
    }
}

struct NotificationsView: View {
    @Environment(AppViewModel.self) private var model

    var body: some View {
        NavigationStack {
            List(model.notifications) { notification in
                VStack(alignment: .leading) {
                    Text(notification.title).font(.headline)
                    Text(notification.body).font(.subheadline)
                    Text("\(notification.status) · \(notification.createdAt)")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            .navigationTitle("Notification History")
            .refreshable { await model.load() }
        }
    }
}

struct SettingsView: View {
    @Environment(AppViewModel.self) private var model
    @State private var baseURL: String = ""
    @State private var apiToken: String = ""
    @State private var garminKey: String = ""
    @State private var connecting = false

    var body: some View {
        NavigationStack {
            Form {
                Section("Backend") {
                    TextField("Server URL", text: $baseURL)
                        .textInputAutocapitalization(.never)
                    SecureField("API token (optional)", text: $apiToken)
                    Button("Save") {
                        model.client.baseURL = baseURL
                        model.client.apiToken = apiToken
                        Task { await model.load() }
                    }
                }

                if let setup = model.garminSetup, setup.mode == "api_key" {
                    Section {
                        HStack {
                            Text(setup.displayName).font(.headline)
                            Spacer()
                            Text(setup.connected ? "Connected" : "Not connected")
                                .font(.caption)
                                .foregroundStyle(setup.connected ? .green : .secondary)
                        }
                        ForEach(Array(setup.steps.enumerated()), id: \.offset) { index, step in
                            HStack(alignment: .top) {
                                Text("\(index + 1).")
                                Text(step).font(.subheadline)
                            }
                        }
                        if let urlString = setup.keyPageUrl, let url = URL(string: urlString) {
                            Link("Open Garmin Personal API Key page", destination: url)
                        }
                        if let note = setup.note {
                            Text(note).font(.caption).foregroundStyle(.secondary)
                        }
                    } header: {
                        Text("How to get your Garmin key")
                    }

                    Section("Connect Garmin") {
                        SecureField("Personal API key (GCDC_...)", text: $garminKey)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        Button(connecting ? "Connecting..." : "Connect Garmin") {
                            Task {
                                connecting = true
                                let ok = await model.connectGarmin(apiKey: garminKey)
                                connecting = false
                                if ok { garminKey = "" }
                            }
                        }
                        .disabled(connecting || garminKey.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        if setup.connected {
                            Button(role: .destructive) {
                                Task { await model.disconnect(provider: "garmin") }
                            } label: {
                                Text("Disconnect Garmin")
                            }
                        }
                    }
                } else {
                    Section("Integrations") {
                        ForEach(model.providers) { provider in
                            HStack {
                                VStack(alignment: .leading) {
                                    Text(provider.displayName)
                                    Text(provider.mode).font(.caption).foregroundStyle(.secondary)
                                }
                                Spacer()
                                Button("Connect") {
                                    Task {
                                        if let url = try? await model.client.connect(provider: provider.id) {
                                            await UIApplication.shared.open(url)
                                            await model.load()
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                if let status = model.statusMessage {
                    Section {
                        Text(status).foregroundStyle(.green)
                    }
                }
                if let error = model.errorMessage {
                    Section {
                        Text(error).foregroundStyle(.red)
                    }
                }
            }
            .navigationTitle("Settings")
            .onAppear {
                baseURL = model.client.baseURL
                apiToken = model.client.apiToken
            }
        }
    }
}
