import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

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
    @State private var selection: Tab = .home

    enum Tab: String, CaseIterable {
        case home = "Home"
        case rules = "Rules"
        case activity = "Activity"
        case coach = "Coach"
        case settings = "Settings"
    }

    var body: some View {
        TabView(selection: $selection) {
            TodayView(goToSettings: { selection = .settings }).tabItem { Label("Home", systemImage: "house.fill") }.tag(Tab.home)
            RulesView().tabItem { Label("Rules", systemImage: "bell.badge") }.tag(Tab.rules)
            NotificationsView().tabItem { Label("Activity", systemImage: "clock.arrow.circlepath") }.tag(Tab.activity)
            CoachView().tabItem { Label("Coach", systemImage: "sparkles") }.tag(Tab.coach)
            SettingsView().tabItem { Label("Settings", systemImage: "gear") }.tag(Tab.settings)
        }
        .task { await model.load(); await model.loadCoach() }
    }
}

struct TodayView: View {
    @Environment(AppViewModel.self) private var model
    let goToSettings: () -> Void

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

    private var hasData: Bool {
        guard let summary = model.summary else { return false }
        return !summary.metrics.isEmpty
    }

    var body: some View {
        NavigationStack {
            List {
                if !hasData {
                    Section {
                        VStack(alignment: .leading, spacing: 10) {
                            Text("No data to show yet")
                                .font(.headline)
                            Text("Connect your health apps to see steps, calories, sleep, and nutrition here.")
                                .foregroundStyle(.secondary)
                            Button("Open Settings & connect apps") {
                                goToSettings()
                            }
                            .buttonStyle(.borderedProminent)
                        }
                        .padding(.vertical, 8)
                    }
                } else if let summary = model.summary, let catalog = model.catalog {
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
                    if model.accounts.isEmpty {
                        Text("No apps connected").foregroundStyle(.secondary)
                    } else {
                        ForEach(model.accounts) { account in
                            HStack {
                                Text(account.displayName ?? account.provider)
                                Spacer()
                                Text(account.status).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            }
            .navigationTitle("Home")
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
    @State private var profileName: String = ""
    @State private var profileEmail: String = ""

    var body: some View {
        NavigationStack {
            Form {
                Section("Profile") {
                    if let profile = model.me?.profile, model.me?.signedIn == true {
                        HStack(spacing: 12) {
                            if let urlString = profile.avatarUrl, let url = URL(string: urlString) {
                                AsyncImage(url: url) { image in image.resizable().scaledToFill() } placeholder: { Color.gray.opacity(0.2) }
                                    .frame(width: 44, height: 44).clipShape(Circle())
                            } else {
                                Image(systemName: "person.crop.circle.fill").font(.system(size: 44)).foregroundStyle(.secondary)
                            }
                            VStack(alignment: .leading) {
                                Text(profile.name ?? "User").font(.headline)
                                if let email = profile.email { Text(email).font(.caption).foregroundStyle(.secondary) }
                            }
                        }
                        Button("Sign out", role: .destructive) {
                            Task {
                                try? await model.client.logout()
                                model.client.sessionToken = ""
                                model.statusMessage = "Signed out."
                                await model.load()
                            }
                        }
                    } else {
                        if model.me?.googleConfigured == true {
                            Button("Sign in with Google") {
                                Task {
                                    if let url = try? await model.client.googleStart(redirect: "healthpulse://auth-complete") {
                                        #if canImport(UIKit)
                                        await UIApplication.shared.open(url)
                                        #endif
                                    } else {
                                        model.errorMessage = "Could not start Google sign-in. Check backend Google settings."
                                    }
                                }
                            }
                        } else {
                            Text("Google sign-in is not configured on the backend. Save a local profile for now.")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                        TextField("Name", text: $profileName)
                        TextField("Email (optional)", text: $profileEmail)
#if canImport(UIKit)
                            .textInputAutocapitalization(.never)
                            .keyboardType(.emailAddress)
#endif
                        Button("Save profile") {
                            Task {
                                guard !profileName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
                                if let token = try? await model.client.saveProfile(name: profileName, email: profileEmail) {
                                    model.client.sessionToken = token
                                    model.statusMessage = "Profile saved."
                                    await model.load()
                                }
                            }
                        }
                    }
                }

                Section("Backend") {
                    TextField("Server URL", text: $baseURL)
#if canImport(UIKit)
                        .textInputAutocapitalization(.never)
                        .keyboardType(.URL)
#endif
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
                        Text("Connect Garmin from Settings. Your key is stored encrypted and never shown again.")
                            .font(.caption).foregroundStyle(.secondary)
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
                        Text("Garmin Connect")
                    }

                    Section("Connect Garmin") {
                        SecureField("Personal API key (GCDC_...)", text: $garminKey)
#if canImport(UIKit)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
#endif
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
                                            #if canImport(UIKit)
                                            await UIApplication.shared.open(url)
                                            #endif
                                            await model.load()
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                Section {
                    Text(model.aiSecurity.isEmpty ? "Anahtarın yalnızca bu cihazda şifreli saklanır, asla yanıt olarak dönmez." : model.aiSecurity)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    ForEach(model.aiProviders) { provider in
                        AIProviderSettingsRow(provider: provider)
                    }
                } header: {
                    Text("AI Sağlayıcılar · Kendi anahtarın")
                }

                if let status = model.statusMessage {
                    Section { Text(status).foregroundStyle(.green) }
                }
                if let error = model.errorMessage {
                    Section { Text(error).foregroundStyle(.red) }
                }
            }
            .navigationTitle("Settings")
            .onAppear {
                baseURL = model.client.baseURL
                apiToken = model.client.apiToken
                profileName = model.me?.profile?.name ?? ""
                profileEmail = model.me?.profile?.email ?? ""
            }
        }
    }
}

struct CoachView: View {
    @Environment(AppViewModel.self) private var model
    @State private var selectedGoals: Set<String> = []
    @State private var draft: String = ""
    @State private var showGoals = false

    private let quickAsks = [
        "Bu hafta için hangi Garmin workout'ları uygun?",
        "Son Garmin aktivitelerimi analiz eder misin?",
        "Uykum ve toparlanmam nasıl?",
        "Kalori ve protein hedefim ne olmalı?"
    ]

    private func send(_ text: String) {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, !model.coachLoading else { return }
        draft = ""
        Task { await model.sendCoachMessage(trimmed, provider: model.selectedAIProvider) }
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
            if let context = model.coachContext {
                HStack {
                    Label(context.garminConnected ? "Garmin · \(context.activities.count) aktivite" : "Garmin bağlı değil",
                          systemImage: context.garminConnected ? "checkmark.circle.fill" : "exclamationmark.circle")
                        .font(.caption)
                        .foregroundStyle(context.garminConnected ? .green : .secondary)
                    Spacer()
                    Button("Hedefler") { showGoals.toggle() }
                        .font(.caption)
                        .buttonStyle(.bordered)
                }
                .padding(.horizontal)
                .padding(.vertical, 6)
                .background(.bar)
            }

            if showGoals, let goals = model.coachGoals {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Hedeflerini seç").font(.headline)
                    ForEach(goals.goals) { goal in
                        Toggle(isOn: Binding(
                            get: { selectedGoals.contains(goal.id) },
                            set: { on in
                                if on { selectedGoals.insert(goal.id) } else { selectedGoals.remove(goal.id) }
                            }
                        )) {
                            VStack(alignment: .leading) {
                                Text(goal.label)
                                Text(goal.description).font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                    Button("Hedefleri kaydet") {
                        Task {
                            await model.saveCoachGoals(Array(selectedGoals))
                            showGoals = false
                        }
                    }
                    .buttonStyle(.borderedProminent)
                }
                .padding()
                .background(.regularMaterial)
            }

            if !model.aiProviders.contains(where: { $0.configured }) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("AI anahtarı gerekli").font(.caption.weight(.semibold))
                    Text("Kendi Gemini (ücretsiz) veya OpenAI anahtarını Ayarlar > AI Sağlayıcılar bölümünden ekle. Anahtarın yalnızca bu cihazda şifreli saklanır ve doğrudan seçtiğin sağlayıcıya gider.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
                .padding(.horizontal)
                .padding(.vertical, 6)
                .background(Color.orange.opacity(0.12))
            } else if model.aiProviders.filter({ $0.configured }).count > 1 {
                Picker("AI sağlayıcı", selection: Binding(
                    get: { model.selectedAIProvider ?? model.aiProviders.first(where: { $0.configured })?.provider ?? "gemini" },
                    set: { model.selectedAIProvider = $0 }
                )) {
                    ForEach(model.aiProviders.filter { $0.configured }) { p in
                        Text(p.label).tag(p.provider)
                    }
                }
                .pickerStyle(.segmented)
                .padding(.horizontal)
            }

            if let error = model.errorMessage {
                Text(error).font(.caption).foregroundStyle(.red).padding(.horizontal)
            }

            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 12) {
                        if model.coachMessages.isEmpty {
                            VStack(alignment: .leading, spacing: 10) {
                                Text("Merhaba! Ben senin AI koçun.")
                                    .font(.headline)
                                Text("Garmin aktivitelerine, günlük sağlık verilerine ve hedeflerine bakarak sorularını yanıtlar, sana uygun workout öneririm.")
                                    .font(.subheadline)
                                    .foregroundStyle(.secondary)
                                Button("Hedeflerimi seç") { showGoals = true }
                                    .buttonStyle(.bordered)
                                ForEach(quickAsks, id: \.self) { q in
                                    Button(q) { send(q) }
                                        .font(.caption)
                                        .buttonStyle(.bordered)
                                }
                            }
                            .padding()
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(.thinMaterial)
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                        }

                        ForEach(model.coachMessages) { msg in
                            HStack {
                                if msg.role == "user" { Spacer() }
                                VStack(alignment: msg.role == "user" ? .trailing : .leading, spacing: 3) {
                                    Text(msg.content)
                                        .font(.footnote)
                                        .textSelection(.enabled)
                                        .padding(10)
                                        .background(msg.role == "user" ? Color.teal.opacity(0.85) : Color.secondary.opacity(0.15))
                                        .foregroundStyle(msg.role == "user" ? .white : .primary)
                                        .clipShape(RoundedRectangle(cornerRadius: 12))
                                    Text(msg.role == "user" ? "Sen" : "AI koç\(msg.provider.map { " · \($0)" } ?? "")")
                                        .font(.caption2)
                                        .foregroundStyle(.secondary)
                                }
                                .frame(maxWidth: 300, alignment: msg.role == "user" ? .trailing : .leading)
                                if msg.role == "assistant" { Spacer() }
                            }
                            .id(msg.id)
                        }

                        if model.coachLoading {
                            HStack {
                                ProgressView().padding(10)
                                Text("Koç düşünüyor...").font(.caption).foregroundStyle(.secondary)
                                Spacer()
                            }
                            .id("loading")
                        }
                    }
                    .padding()
                }
                .onChange(of: model.coachMessages.count) { _, _ in
                    if let last = model.coachMessages.last {
                        withAnimation { proxy.scrollTo(last.id, anchor: .bottom) }
                    }
                }
            }

            Divider()
            HStack(spacing: 8) {
                TextField("Koça bir soru sor...", text: $draft, axis: .vertical)
                    .textFieldStyle(.roundedBorder)
                    .lineLimit(1...4)
                    .disabled(model.coachLoading)
                Button {
                    send(draft)
                } label: {
                    Image(systemName: "paperplane.fill")
                }
                .buttonStyle(.borderedProminent)
                .disabled(model.coachLoading || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
            .padding()
            .background(.bar)
        }
        .navigationTitle("AI Koç")
#if canImport(UIKit)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Temizle") { Task { await model.clearCoachChat() } }
                    .disabled(model.coachMessages.isEmpty)
            }
        }
#endif
        .task {
            await model.loadCoach()
            selectedGoals = Set(model.coachGoals?.selected ?? [])
        }
        }
    }
}

struct AIProviderSettingsRow: View {
    @Environment(AppViewModel.self) private var model
    let provider: AIProviderStatus
    @State private var apiKey: String = ""
    @State private var modelName: String = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                VStack(alignment: .leading) {
                    Text(provider.label).font(.headline)
                    Text(provider.configured ? "\(provider.keyHint ?? "") · model: \(provider.model)" : "Varsayılan model: \(provider.defaultModel)")
                        .font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                Text(provider.configured ? "Aktif" : "Kapalı")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(provider.configured ? .green : .secondary)
            }
            if let url = URL(string: provider.keyPageUrl) {
                Link("API anahtarını buradan al", destination: url)
                    .font(.caption)
            }
            SecureField("API anahtarı", text: $apiKey)
#if canImport(UIKit)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
#endif
            TextField("Model (opsiyonel)", text: $modelName)
#if canImport(UIKit)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
#endif
            HStack {
                Button("Kaydet") {
                    Task {
                        await model.saveAIKey(provider: provider.provider, apiKey: apiKey, model: modelName.isEmpty ? nil : modelName)
                        apiKey = ""
                    }
                }
                .buttonStyle(.borderedProminent)
                .disabled(apiKey.trimmingCharacters(in: .whitespacesAndNewlines).count < 8)
                if provider.configured {
                    Button(role: .destructive) {
                        Task { await model.removeAIKey(provider: provider.provider) }
                    } label: { Text("Kaldır") }
                }
            }
        }
        .padding(.vertical, 4)
        .onAppear { modelName = provider.model }
    }
}
