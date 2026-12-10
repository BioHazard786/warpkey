package com.biohazard786.warpkey.ui.auth

import android.security.keystore.KeyPermanentlyInvalidatedException
import android.view.HapticFeedbackConstants
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.biohazard786.warpkey.App
import com.biohazard786.warpkey.ui.AuthResult
import com.biohazard786.warpkey.ui.AuthScaffold
import com.biohazard786.warpkey.ui.ErrorText
import com.biohazard786.warpkey.ui.PrimaryButton
import com.biohazard786.warpkey.ui.authenticate
import java.security.GeneralSecurityException
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

// No ViewModel: the only state is the last error, and the prompt needs the activity anyway.
@Composable
fun LockScreen(app: App) {
  val context = LocalContext.current
  val view = LocalView.current
  val lifecycle = LocalLifecycleOwner.current.lifecycle
  val scope = rememberCoroutineScope()
  var busy by remember { mutableStateOf(false) }
  var error by remember { mutableStateOf<String?>(null) }

  suspend fun unlock() {
    if (busy) return
    busy = true
    error = null
    try {
      when (val result = authenticate(context, "Unlock Warpkey", app.tokens.decryptCipher())) {
        is AuthResult.Success -> {
          app.tokens.unlock(result.cipher)
          view.performHapticFeedback(HapticFeedbackConstants.CONFIRM)
        }
        AuthResult.Cancelled -> {}
        is AuthResult.Failed -> error = result.message
      }
    } catch (_: KeyPermanentlyInvalidatedException) {
      app.tokens.clear() // The key is gone for good, so is the session: sign in again.
    } catch (_: GeneralSecurityException) {
      error = "Couldn't unlock. Try again, or sign out and back in."
    } finally {
      busy = false
    }
  }

  // Offer the prompt once, and only when visible: locking on screen-off must not prompt in the dark.
  LaunchedEffect(Unit) {
    lifecycle.currentStateFlow.first { it == Lifecycle.State.RESUMED }
    unlock()
  }

  AuthScaffold("Locked.", "Unlock with your fingerprint, face or screen lock.") {
    ErrorText(error)
    PrimaryButton("Unlock", loading = busy, onClick = { scope.launch { unlock() } })
    TextButton(onClick = { app.tokens.clear() }) { Text("Sign out") }
  }
}
