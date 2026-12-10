plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.compose.multiplatform)
    alias(libs.plugins.kotlin.compose)
}
kotlin { jvmToolchain(21) }
val os = System.getProperty("os.name").lowercase()
val arm = System.getProperty("os.arch").lowercase() in listOf("aarch64", "arm64")
val fxPlatform = when {
    os.startsWith("mac") -> if (arm) "mac-aarch64" else "mac"
    os.startsWith("windows") -> "win"
    os.startsWith("linux") -> if (arm) "linux-aarch64" else "linux"
    else -> error("Unsupported desktop OS: $os")
}
dependencies {
    testImplementation(kotlin("test-junit"))
    implementation(compose.desktop.currentOs)
    implementation(project(":catalog-presentation"))
    implementation(project(":account-core"))
    implementation(project(":account-presentation"))
    implementation(project(":innertube"))
    implementation(project(":playback-core"))
    implementation(project(":playback-data"))
    implementation(project(":playback-presentation"))
    implementation(project(":library-core"))
    implementation(project(":library-data"))
    implementation(project(":modules-runtime"))
    implementation(project(":modules-presentation"))
    implementation(libs.room.runtime)
    implementation(libs.koin.compose)
    implementation(libs.kotlinx.coroutines.swing)
    implementation(libs.ktor.client.okhttp)
    listOf("base", "graphics", "media", "swing").forEach {
        implementation("org.openjfx:javafx-$it:" + libs.versions.javafx.get() + ":$fxPlatform")
    }
}
compose.desktop {
    application { mainClass = "com.breezze.desktop.MainKt" }
}
