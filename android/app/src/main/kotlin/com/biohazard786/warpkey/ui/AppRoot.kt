package com.biohazard786.warpkey.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.togetherWith
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.LocalViewModelStoreOwner
import androidx.lifecycle.viewmodel.compose.viewModel
import com.biohazard786.warpkey.App
import com.biohazard786.warpkey.data.Session
import com.biohazard786.warpkey.ui.auth.LockScreen
import com.biohazard786.warpkey.ui.auth.ServerScreen
import com.biohazard786.warpkey.ui.auth.ServerViewModel
import com.biohazard786.warpkey.ui.auth.SignInScreen
import com.biohazard786.warpkey.ui.auth.SignInViewModel
import com.biohazard786.warpkey.ui.home.HomeScreen
import okhttp3.HttpUrl

private enum class Kind {
  Server,
  SignIn,
  Lock,
  Home,
}

// The server travels with the screen: a screen that is animating out keeps the one it was built for.
private data class Screen(val kind: Kind, val server: HttpUrl?)

/** Holds the signed-in screens' ViewModels, so one account's data never greets the next. */
class SessionViewModels : ViewModel(), ViewModelStoreOwner {
  override val viewModelStore = ViewModelStore()

  override fun onCleared() = viewModelStore.clear()
}

/**
 * Clears when a signed-in screen has finished leaving after a sign-out. Any earlier and its last
 * frames would recreate the ViewModels just thrown away.
 */
@Composable
private fun ClearOnSignOut(app: App, models: SessionViewModels) {
  DisposableEffect(Unit) { onDispose { if (app.tokens.session.value == Session.SignedOut) models.viewModelStore.clear() } }
}

@Composable
fun AppRoot() {
  val app = LocalContext.current.applicationContext as App
  val server by app.settings.server.collectAsStateWithLifecycle()
  val session by app.tokens.session.collectAsStateWithLifecycle()
  val signedIn = viewModel { SessionViewModels() }

  val kind =
    when {
      server == null -> Kind.Server
      session == Session.SignedOut -> Kind.SignIn
      session == Session.Locked -> Kind.Lock
      else -> Kind.Home
    }
  val spatial = MaterialTheme.motionScheme.defaultSpatialSpec<Float>()
  val effects = MaterialTheme.motionScheme.defaultEffectsSpec<Float>()

  AnimatedContent(
    targetState = Screen(kind, server),
    transitionSpec = { fadeIn(effects) + scaleIn(spatial, initialScale = 0.94f) togetherWith fadeOut(effects) },
    label = "screen",
  ) { (target, address) ->
    when (target) {
      Kind.Server -> ServerScreen(viewModel { ServerViewModel(app) })
      // Keyed by server: switching servers starts a fresh form.
      Kind.SignIn -> SignInScreen(viewModel(key = "sign-in:$address") { SignInViewModel(app, app.api(checkNotNull(address))) })
      Kind.Lock -> {
        ClearOnSignOut(app, signedIn)
        LockScreen(app)
      }
      Kind.Home -> {
        ClearOnSignOut(app, signedIn)
        CompositionLocalProvider(LocalViewModelStoreOwner provides signedIn) {
          HomeScreen(app, remember(address) { app.api(checkNotNull(address)) })
        }
      }
    }
  }
}
