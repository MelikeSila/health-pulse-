// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "HealthPulse",
    platforms: [
        .iOS(.v17)
    ],
    products: [
        .executable(name: "HealthPulse", targets: ["HealthPulseApp"])
    ],
    targets: [
        .executableTarget(name: "HealthPulseApp", path: "Sources/HealthPulseApp")
    ]
)
