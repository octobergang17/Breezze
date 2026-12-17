import org.jetbrains.compose.desktop.application.dsl.TargetFormat
import java.util.Properties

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
    implementation(libs.compose.multiplatform.animation)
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
    if (os.startsWith("windows")) implementation(libs.jnaPlatform) else compileOnly(libs.jnaPlatform)
    implementation(libs.ktor.client.okhttp)
    listOf("base", "graphics", "media", "swing").forEach {
        implementation("org.openjfx:javafx-$it:" + libs.versions.javafx.get() + ":$fxPlatform")
    }
}
val repositoryDirectory = rootProject.layout.projectDirectory.dir("../..")
tasks.processResources {
    from(repositoryDirectory.file("public/brand/breezze-symbol-white.svg"))
}
val versionProperties = Properties().apply {
    repositoryDirectory.file("version.properties").asFile.inputStream().use(::load)
}
val breezzeVersion = listOf("MAJOR", "MINOR", "PATCH").joinToString(".") { part ->
    versionProperties.getProperty("VERSION_$part").toInt().toString()
}

compose.desktop {
    application {
        mainClass = "com.breezze.desktop.MainKt"
        nativeDistributions {
            targetFormats(TargetFormat.Dmg, TargetFormat.Msi, TargetFormat.Deb)
            packageName = "Breezze"
            packageVersion = breezzeVersion
            includeAllModules = true
            macOS {
                bundleID = "com.breezze.app"
                iconFile.set(layout.projectDirectory.file("src/main/packaging/breezze.icns"))
            }
            windows {
                iconFile.set(layout.projectDirectory.file("src/main/packaging/breezze.ico"))
            }
            linux {
                iconFile.set(repositoryDirectory.file("public/brand/breezze-app-icon-1024.png"))
            }
        }
    }
}
