plugins {
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.android.kmp.library)
}

group = "com.convx.shared.presentation"
version = "0.1.0"

kotlin {
    android {
        namespace = "com.convx.music.account.presentation"
        compileSdk = project.providers.gradleProperty("breezzeCompileSdk").map { it.toInt() }.orElse(37).get()
        minSdk = 26
    }

    iosArm64()
    iosSimulatorArm64()
    jvm("desktop")

    sourceSets {
        commonMain.dependencies {
            api(project(":account-core"))
            api(libs.kotlinx.coroutines.core)
            implementation(libs.koin.core)
        }
        commonTest.dependencies {
            implementation(kotlin("test"))
            implementation(libs.kotlinx.coroutines.test)
        }
    }
}
