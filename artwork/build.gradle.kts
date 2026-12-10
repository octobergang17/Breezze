plugins {
    id("com.android.library")
}

android {
    namespace = "com.convx.artwork"
    compileSdk = project.providers.gradleProperty("breezzeCompileSdk").map { it.toInt() }.orElse(37).get()
    defaultConfig { minSdk = 26 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }
}

kotlin { jvmToolchain(21) }

dependencies {
    implementation(libs.compose.runtime)
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:${libs.versions.coroutinesGuava.get()}")
    testImplementation(libs.junit)
}
