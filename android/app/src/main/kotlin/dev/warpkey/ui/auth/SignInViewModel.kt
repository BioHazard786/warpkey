package dev.warpkey.ui.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.warpkey.App
import dev.warpkey.data.ApiException
import dev.warpkey.data.WarpkeyApi
import java.security.GeneralSecurityException
import javax.crypto.Cipher
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** [api] is fixed for this form's server, so a pending token can never be sent anywhere else. */
class SignInViewModel(private val app: App, private val api: WarpkeyApi) : ViewModel() {
  data class State(
    val loading: Boolean = false,
    /** Signed in on the server; waiting for the user to lock the token to this phone. */
    val awaitingLock: Boolean = false,
    val needsSetup: Boolean = false,
    val error: String? = null,
  )

  val origin = api.origin

  private val _state = MutableStateFlow(State())
  val state: StateFlow<State> = _state.asStateFlow()

  // Kept out of State so it can't end up in a log line or a saved bundle.
  private var pendingToken: String? = null

  fun refresh() {
    viewModelScope.launch {
      // Only drives the "finish setup" hint; sign-in reports connection problems itself.
      val config = runCatching { api.config() }.getOrNull() ?: return@launch
      _state.update { it.copy(needsSetup = config.needsSetup) }
    }
  }

  fun signIn(email: String, password: String) {
    if (_state.value.loading) return
    if (email.isBlank() || password.isEmpty()) {
      fail("Enter your email and password.")
      return
    }
    _state.update { it.copy(loading = true, error = null) }
    viewModelScope.launch {
      try {
        pendingToken = api.signIn(email.trim(), password)
        _state.update { it.copy(awaitingLock = true) }
      } catch (e: ApiException) {
        fail(e.message)
      }
    }
  }

  /** The prompt succeeded: [cipher] may encrypt the token once. */
  fun secure(cipher: Cipher) {
    val token = pendingToken ?: return
    try {
      app.tokens.save(cipher, token)
      pendingToken = null
      _state.update { State() }
    } catch (_: GeneralSecurityException) {
      abandon("Couldn't save your session securely. Try again.")
    }
  }

  /** A session we can't protect isn't kept: end it on the server too. */
  fun abandon(reason: String) {
    val token = pendingToken
    pendingToken = null
    fail(reason)
    if (token != null) app.scope.launch { runCatching { api.signOut(token) } }
  }

  override fun onCleared() {
    if (pendingToken != null) abandon("")
  }

  private fun fail(message: String?) = _state.update { State(needsSetup = it.needsSetup, error = message) }
}
