package com.biohazard786.warpkey.ui.auth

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
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.first
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.Lifecycle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.Alignment
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.LoadingIndicator
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.layout.size
import androidx.activity.compose.BackHandler
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.saveable.rememberSaveable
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
import com.biohazard786.warpkey.App
import androidx.annotation.DrawableRes
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.width
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import com.biohazard786.warpkey.ui.Glyph
import com.biohazard786.warpkey.R
import com.biohazard786.warpkey.ui.IconAction
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.text.style.TextAlign
import com.biohazard786.warpkey.ui.AuthScaffold
import com.biohazard786.warpkey.ui.ErrorText
import com.biohazard786.warpkey.ui.PrimaryButton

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
  val lifecycle = LocalLifecycleOwner.current.lifecycle
  val scope = rememberCoroutineScope()

  // Re-read on return: the user may have just set a screen lock, or finished setup in the browser.
  LifecycleResumeEffect(vm) {
    hasScreenLock = context.getSystemService(KeyguardManager::class.java).isDeviceSecure
    vm.refresh()
    onPauseOrDispose {}
  }

  LaunchedEffect(state.awaitingLock) {
    if (!state.awaitingLock) return@LaunchedEffect
    // The save sheet needs the app in front, and an approval can arrive while the user is still in the browser.
    lifecycle.currentStateFlow.first { it == Lifecycle.State.RESUMED }
    if (state.offerSave && password.text.isNotEmpty()) offerToSave(context, email.text.toString(), password.text.toString())
    vm.secure()
  }

  when (val step = state.step) {
    SignInViewModel.Step.SecondFactor -> SecondFactor(vm, state)
    is SignInViewModel.Step.Approval -> Approval(vm, step)
    SignInViewModel.Step.Form ->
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
          trailingIcon = {
            IconAction(
              if (showPassword) R.drawable.ic_visibility_off else R.drawable.ic_visibility,
              if (showPassword) "Hide password" else "Show password",
            ) {
              showPassword = !showPassword
            }
          },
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
        val ready = hasScreenLock && !state.loading
        val config = state.config
        OrDivider()
        ProviderButton(R.drawable.ic_passkey, "Sign in with a passkey", ready) {
          scope.launch { vm.signInWithPasskey { options -> pickSignIn(context, options) } }
        }
        if (config?.googleClientId != null) {
          ProviderButton(R.drawable.ic_google, "Sign in with Google", ready) {
            scope.launch { vm.signInWithGoogle { clientId, nonce -> pickGoogle(context, clientId, nonce) } }
          }
        }
        if (config?.github == true) {
          // No native GitHub sign-in: the web signs in, then approves this phone.
          ProviderButton(R.drawable.ic_github, "Sign in with GitHub", ready) { vm.approveFromWeb(openBrowser = true) }
        }
        if (config?.deviceAuth == true) {
          TextButton(onClick = { vm.approveFromWeb() }, enabled = ready, modifier = Modifier.fillMaxWidth()) { Text("Approve from the web instead") }
        }
        if (state.config?.needsSetup == true) {
          FilledTonalButton(onClick = { uriHandler.openUri("${vm.origin}/setup") }, modifier = Modifier.fillMaxWidth()) {
            Text("New server: finish setup in the browser")
          }
        }
        Text(
          "Invited? Open your invite link in the browser first, then sign in here.",
          style = MaterialTheme.typography.bodySmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        TextButton(onClick = { app.changeServer(null) }) { Text("Use a different server") }
      }
  }
}

@Composable
private fun SecondFactor(vm: SignInViewModel, state: SignInViewModel.State) {
  // Not saveable: a one-time code has no business in the instance state.
  val code = remember { TextFieldState() }
  var backup by remember { mutableStateOf(false) }
  val submit = { vm.submitCode(code.text.toString(), backup) }
  BackHandler(onBack = vm::back)
  AuthScaffold("One more step.", if (backup) "Enter one of your backup codes." else "Enter the code from your authenticator app.") {
    OutlinedTextField(
      state = code,
      label = { Text(if (backup) "Backup code" else "6-digit code") },
      lineLimits = TextFieldLineLimits.SingleLine,
      keyboardOptions =
        KeyboardOptions(
          keyboardType = if (backup) KeyboardType.Ascii else KeyboardType.NumberPassword,
          autoCorrectEnabled = false,
          imeAction = ImeAction.Done,
        ),
      onKeyboardAction = { submit() },
      modifier = Modifier.fillMaxWidth().semantics { contentType = ContentType.SmsOtpCode },
    )
    ErrorText(state.error)
    PrimaryButton("Verify", state.loading, onClick = submit)
    TextButton(
      onClick = {
        backup = !backup
        code.clearText()
      }
    ) {
      Text(if (backup) "Use your authenticator app" else "Use a backup code")
    }
    TextButton(onClick = vm::back) { Text("Back to sign in") }
  }
}

@Composable
private fun Approval(vm: SignInViewModel, step: SignInViewModel.Step.Approval) {
  val uriHandler = LocalUriHandler.current
  val userCode = step.userCode
  // Built from the address the user typed, not from anything the reply says.
  val open = { uriHandler.openUri("${vm.origin}/device?user_code=$userCode") }
  // Once per code, not again after the screen rotates.
  var opened by rememberSaveable(userCode) { mutableStateOf(false) }
  LaunchedEffect(userCode) {
    if (step.openBrowser && !opened) {
      opened = true
      open()
    }
  }
  BackHandler(onBack = vm::back)
  AuthScaffold("Approve on the web.", "Sign in on the web, any way you like, then approve the request showing this code.") {
    Text(
      userCode.chunked(4).joinToString("-"),
      style = MaterialTheme.typography.displaySmallEmphasized,
      fontFamily = FontFamily.Monospace,
      color = MaterialTheme.colorScheme.onSecondaryContainer,
      textAlign = TextAlign.Center,
      modifier =
        Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.secondaryContainer, MaterialTheme.shapes.extraLarge).padding(24.dp),
    )
    LoadingIndicator(Modifier.size(64.dp).align(Alignment.CenterHorizontally))
    PrimaryButton("Open on web", loading = false, onClick = open)
    TextButton(onClick = vm::back) { Text("Cancel") }
  }
}

@Composable
private fun OrDivider() =
  Row(Modifier.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
    HorizontalDivider(Modifier.weight(1f))
    Text(
      "Or continue with",
      style = MaterialTheme.typography.labelMedium,
      color = MaterialTheme.colorScheme.onSurfaceVariant,
      modifier = Modifier.padding(horizontal = 12.dp),
    )
    HorizontalDivider(Modifier.weight(1f))
  }

/** One sign-in method, drawn like the web's provider buttons. */
@Composable
private fun ProviderButton(@DrawableRes icon: Int, label: String, enabled: Boolean, onClick: () -> Unit) =
  OutlinedButton(onClick = onClick, enabled = enabled, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp)) {
    Glyph(icon, modifier = Modifier.size(ButtonDefaults.IconSize))
    Spacer(Modifier.width(ButtonDefaults.IconSpacing))
    Text(label)
  }
