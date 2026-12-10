package dev.warpkey

import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.warpkey.ui.AppRoot
import dev.warpkey.ui.theme.WarpkeyTheme

class MainActivity : ComponentActivity() {
  private val app
    get() = application as App

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    // Blocks screenshots, screen recording and the recent-apps thumbnail.
    if (BuildConfig.SECURE_WINDOW) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    enableEdgeToEdge()
    setContent {
      val theme by app.settings.theme.collectAsStateWithLifecycle()
      val dynamicColor by app.settings.dynamicColor.collectAsStateWithLifecycle()
      WarpkeyTheme(theme, dynamicColor) {
        Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) { AppRoot() }
      }
    }
  }

  override fun onStart() {
    super.onStart()
    app.lock.check()
  }

  override fun onUserInteraction() {
    super.onUserInteraction()
    app.lock.touch()
  }
}
