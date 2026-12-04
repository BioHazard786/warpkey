package dev.warpkey.ui.auth

import android.app.KeyguardManager
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.TextObfuscationMode
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.OutlinedSecureTextField
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.isSensitiveData
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.warpkey.App
import dev.warpkey.ui.AuthResult
import dev.warpkey.ui.AuthScaffold
import dev.warpkey.ui.ErrorText
import dev.warpkey.ui.PrimaryButton
import dev.warpkey.ui.authenticate

@Composable
fun SignInScreen(vm: SignInViewModel) {
  val state by vm.state.collectAsStateWithLifecycle()
  val context = LocalContext.current
  val app = context.applicationContext as App
  val uriHandler = LocalUriHandler.current
  val email = rememberTextFieldState()
  // Not rememberTextFieldState: that would write the password into the saved instance state.
  val password = remember { TextFieldState() }
  var showPassword by remember { mutableStateOf(false) }
  var hasScreenLock by remember { mutableStateOf(true) }
  val submit = { if (hasScreenLock) vm.signIn(email.text.toString(), password.text.toString()) }

  // Re-read on return: the user may have just set a screen lock, or finished setup in the browser.
  LifecycleResumeEffect(vm) {
    hasScreenLock = context.getSystemService(KeyguardManager::class.java).isDeviceSecure
    vm.refresh()
    onPauseOrDispose {}
  }

  LaunchedEffect(state.awaitingLock) {
    if (!state.awaitingLock) return@LaunchedEffect
    val cipher =
      runCatching { app.tokens.encryptCipher() }
        .getOrElse {
          vm.abandon("Couldn't set up secure storage. Check that a screen lock is set.")
          return@LaunchedEffect
        }
    when (val result = authenticate(context, "Lock Warpkey to this phone", cipher)) {
      is AuthResult.Success -> vm.secure(result.cipher)
      AuthResult.Cancelled -> vm.abandon("Sign-in cancelled. Warpkey needs your screen lock to protect the session.")
      is AuthResult.Failed -> vm.abandon(result.message)
    }
  }

  AuthScaffold("Sign in.", vm.origin.substringAfter("://")) {
    OutlinedTextField(
      state = email,
      label = { Text("Email") },
      lineLimits = TextFieldLineLimits.SingleLine,
      keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next),
      modifier = Modifier.fillMaxWidth().semantics { contentType = ContentType.Username + ContentType.EmailAddress },
    )
    OutlinedSecureTextField(
      state = password,
      label = { Text("Password") },
      textObfuscationMode = if (showPassword) TextObfuscationMode.Visible else TextObfuscationMode.RevealLastTyped,
      trailingIcon = { TextButton(onClick = { showPassword = !showPassword }) { Text(if (showPassword) "Hide" else "Show") } },
      keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
      onKeyboardAction = { submit() },
      // Compose masks only what's drawn, not the accessibility text. On Android 14+ this hides the
      // field from every accessibility service that isn't a real accessibility tool.
      modifier =
        Modifier.fillMaxWidth().semantics {
          contentType = ContentType.Password
          isSensitiveData = true
        },
    )
    if (!hasScreenLock) ErrorText("Set a screen lock (PIN, pattern or fingerprint) on this phone to use Warpkey.")
    ErrorText(state.error)
    PrimaryButton("Sign in", state.loading, onClick = submit, enabled = hasScreenLock)
    if (state.needsSetup) {
      FilledTonalButton(onClick = { uriHandler.openUri("${vm.origin}/setup") }, modifier = Modifier.fillMaxWidth()) {
        Text("New server: finish setup in the browser")
      }
    }
    Text("Invited? Open your invite link in the browser first, then sign in here.")
    TextButton(onClick = { app.changeServer(null) }) { Text("Use a different server") }
  }
}
