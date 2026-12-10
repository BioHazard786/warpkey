import java.util.Properties

plugins {
  alias(libs.plugins.android.application)
  alias(libs.plugins.compose.compiler)
  alias(libs.plugins.kotlin.serialization)
}

// Release signing, from the untracked local.properties. Without it the release APK is left unsigned.
val signing = Properties().apply { rootProject.file("local.properties").takeIf { it.exists() }?.inputStream()?.use(::load) }

android {
  namespace = "dev.warpkey"
  compileSdk { version = release(37) { minorApiLevel = 2 } }
  defaultConfig {
    applicationId = "com.biohazard786.warpkey" // namespace stays dev.warpkey: it only names the Kotlin packages
    // Android 11: the first release where one Keystore key can accept biometrics or the screen lock.
    minSdk = 30
    targetSdk = 37
    versionCode = providers.gradleProperty("versionCode").map(String::toInt).getOrElse(1)
    versionName = providers.gradleProperty("versionName").getOrElse("0.1.0")
  }

  signingConfigs {
    signing.getProperty("storeFile")?.let { path ->
      create("release") {
        // Relative to app/, the Gradle convention.
        storeFile = file(path)
        storePassword = signing.getProperty("storePassword")
        keyAlias = signing.getProperty("keyAlias")
        keyPassword = signing.getProperty("keyPassword")
      }
    }
  }

  // Windows are FLAG_SECURE unless a developer opts out to take screenshots: -PallowScreenshots
  val secureWindow = "${!providers.gradleProperty("allowScreenshots").isPresent}"
  buildTypes {
    debug { buildConfigField("boolean", "SECURE_WINDOW", secureWindow) }
    release {
      signingConfig = signingConfigs.findByName("release")
      buildConfigField("boolean", "SECURE_WINDOW", secureWindow)
      isMinifyEnabled = true
      isShrinkResources = true
      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
    }
  }

  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }

  buildFeatures {
    compose = true
    buildConfig = true
  }
}

kotlin {
  jvmToolchain(17)
  compilerOptions {
    optIn.addAll(
      "androidx.compose.material3.ExperimentalMaterial3Api",
      "androidx.compose.material3.ExperimentalMaterial3ExpressiveApi",
      "androidx.compose.ui.text.ExperimentalTextApi",
    )
  }
}

dependencies {
  implementation(platform(libs.androidx.compose.bom))
  implementation(libs.androidx.activity.compose)
  implementation(libs.androidx.lifecycle.runtime.compose)
  implementation(libs.androidx.lifecycle.viewmodel.compose)
  implementation(libs.androidx.compose.ui)
  implementation(libs.androidx.compose.ui.tooling.preview)
  implementation(libs.androidx.compose.material3)
  implementation(libs.androidx.compose.material3.navigation.suite)
  implementation(libs.androidx.navigation3.runtime)
  implementation(libs.androidx.navigation3.ui)
  implementation(libs.androidx.lifecycle.viewmodel.navigation3)
  // Installs the baseline profiles Compose ships, so sideloaded APKs aren't JIT-only at first launch.
  // One system sheet for saved passwords, passkeys and Google; Play services backs it before Android 14.
  implementation(libs.androidx.credentials)
  implementation(libs.androidx.credentials.play)
  implementation(libs.googleid)
  implementation(libs.androidx.profileinstaller)
  debugImplementation(libs.androidx.compose.ui.tooling)

  implementation(libs.okhttp)
  implementation(libs.kotlinx.serialization.json)
  implementation(libs.kotlinx.coroutines.android)

  testImplementation(libs.junit)
  testImplementation(libs.kotlinx.coroutines.test)
  testImplementation(libs.okhttp.mockwebserver)
}
