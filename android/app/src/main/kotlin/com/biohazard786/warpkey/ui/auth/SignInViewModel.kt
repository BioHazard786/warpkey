package com.biohazard786.warpkey.ui.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.biohazard786.warpkey.App
import com.biohazard786.warpkey.data.ApiException
import com.biohazard786.warpkey.data.PasswordSignIn
import com.biohazard786.warpkey.data.ServerConfig
import com.biohazard786.warpkey.data.WarpkeyApi
import com.biohazard786.warpkey.data.awaitApproval
import java.security.GeneralSecurityException
import java.security.SecureRandom
import java.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** [api] is fixed for this form's server, so a pending token can never be sent anywhere else. */
class SignInViewModel(private val app: App, private val api: WarpkeyApi) : ViewModel() {
  sealed interface Step {
    data object Form : Step

    data object SecondFactor : Step

    /** Showing [userCode] while someone approves it in a browser; [openBrowser] opens it there by itself. */
    data class Approval(val userCode: String, val openBrowser: Boolean = false) : Step
  }

  data class State(
    val step: Step = Step.Form,
    val loading: Boolean = false,
    /** Signed in on the server; waiting for the user to lock the token to this phone. */
    val awaitingLock: Boolean = false,
    /** The password was typed here, so it's worth offering to the password manager. */
    val offerSave: Boolean = false,
    val config: ServerConfig? = null,
    val error: String? = null,
  )

  val origin = api.origin

  private val _state = MutableStateFlow(State())
  val state: StateFlow<State> = _state.asStateFlow()

  // Kept out of State so they can't end up in a log line or a saved bundle.
  private var pendingToken: String? = null
  private var challenge = ""
  private var approval: Job? = null

  fun refresh() {
    viewModelScope.launch {
      // Only decides what to offer; sign-in reports connection problems itself.
      val config = runCatching { api.config() }.getOrNull() ?: return@launch
      _state.update { it.copy(config = config) }
    }
  }

  fun signIn(email: String, password: String) {
    if (email.isBlank() || password.isEmpty()) return fail("Enter your email and password.")
    attempt { password(email.trim(), password, typed = true) }
  }

  fun submitCode(code: String, backup: Boolean) {
    if (code.isBlank()) return fail("Enter the code.")
    attempt { signedIn(api.verifySecondFactor(challenge, code.trim(), backup)) }
  }

  // The pickers run in the screen's scope, since the system sheets belong to the activity.

  /** Passkeys need the server to vouch for this app (assetlinks), so a server without that says so here. */
  suspend fun signInWithPasskey(pick: suspend (options: String) -> Picked?) = external { config ->
    if (!config.passkeys) throw CredentialFailure("This server isn't set up for passkeys in the app yet.")
    val ceremony = api.passkeyChallenge()
    finish(pick(ceremony.options), ceremony.cookie, nonce = "")
  }

  suspend fun signInWithGoogle(pick: suspend (clientId: String, nonce: String) -> Picked?) = external { config ->
    val clientId = config.googleClientId ?: throw CredentialFailure("This server doesn't offer Google sign-in.")
    val nonce = Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(32).also { SecureRandom().nextBytes(it) })
    try {
      finish(pick(clientId, nonce), cookie = "", nonce)
    } catch (_: CredentialUnavailable) {
      // No Credential Manager or Play services here: Google sign-in on the web works anywhere.
      _state.update { it.copy(loading = false) }
      approveFromWeb(openBrowser = true)
    }
  }

  private suspend fun external(run: suspend (ServerConfig) -> Unit) {
    if (_state.value.loading) return
    _state.update { it.copy(loading = true, offerSave = false, error = null) }
    try {
      run(api.config())
    } catch (e: ApiException) {
      fail(e.message)
    } catch (e: CredentialFailure) {
      fail(e.message)
    }
  }

  private suspend fun finish(picked: Picked?, cookie: String, nonce: String) {
    when (picked) {
      null -> _state.update { it.copy(loading = false) }
      is Picked.Password -> password(picked.email, picked.password, typed = false)
      is Picked.Passkey -> signedIn(api.signInWithPasskey(picked.response, cookie))
      is Picked.Google -> signedIn(api.signInWithGoogle(picked.idToken, nonce))
    }
  }

  /** [openBrowser]: for sign-ins only the web can do (GitHub, Google without Play services). */
  fun approveFromWeb(openBrowser: Boolean = false) {
    if (_state.value.loading) return
    _state.update { it.copy(loading = true, offerSave = false, error = null) }
    approval =
      viewModelScope.launch {
        try {
          val code = api.deviceCode()
          _state.update { it.copy(step = Step.Approval(code.userCode, openBrowser), loading = false) }
          signedIn(api.awaitApproval(code))
        } catch (e: ApiException) {
          _state.update { it.copy(step = Step.Form) }
          fail(e.message)
        }
      }
  }

  fun back() {
    approval?.cancel()
    challenge = ""
    _state.update { State(config = it.config) }
  }

  /** Keeps the new session on this phone. No prompt: the lock key encrypts without one. */
  fun secure() {
    val token = pendingToken ?: return
    viewModelScope.launch {
      try {
        withContext(Dispatchers.Default) { app.tokens.save(token) }
        pendingToken = null
        back()
      } catch (_: GeneralSecurityException) {
        abandon("Couldn't save your session securely. Check that a screen lock is set, then try again.")
      }
    }
  }

  /** A session we can't protect isn't kept: end it on the server too. */
  fun abandon(reason: String) {
    val token = pendingToken
    pendingToken = null
    _state.update { it.copy(step = Step.Form) }
    fail(reason)
    if (token != null) app.scope.launch { runCatching { api.signOut(token) } }
  }

  override fun onCleared() {
    if (pendingToken != null) abandon("")
  }

  private fun attempt(action: suspend () -> Unit) {
    if (_state.value.loading) return
    _state.update { it.copy(loading = true, error = null) }
    viewModelScope.launch {
      try {
        action()
      } catch (e: ApiException) {
        fail(e.message)
      }
    }
  }

  private suspend fun password(email: String, password: String, typed: Boolean) {
    _state.update { it.copy(offerSave = typed) }
    when (val result = api.signIn(email, password)) {
      is PasswordSignIn.Done -> signedIn(result.token)
      is PasswordSignIn.NeedsCode -> {
        challenge = result.cookie
        _state.update { it.copy(step = Step.SecondFactor, loading = false) }
      }
    }
  }

  private fun signedIn(token: String) {
    pendingToken = token
    _state.update { it.copy(loading = true, awaitingLock = true, error = null) }
  }

  private fun fail(message: String?) = _state.update { it.copy(loading = false, awaitingLock = false, error = message) }
}
