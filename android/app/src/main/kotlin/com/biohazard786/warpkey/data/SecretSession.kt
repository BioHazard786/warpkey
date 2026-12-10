package com.biohazard786.warpkey.data

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

private const val REVEAL_MILLIS = 60_000L

/** One credential's revealed secrets. Nothing here outlives [hide] or a minute on screen. */
class SecretSession(
  private val scope: CoroutineScope,
  private val now: () -> Long,
  private val fetch: suspend () -> Secret,
  private val fetchTotp: suspend () -> Totp,
) {
  class Code(val value: String, val expiresAt: Long)

  data class State(
    val secret: Secret? = null,
    val code: Code? = null,
    val busy: Boolean = false,
    val error: String? = null,
  )

  private val _state = MutableStateFlow(State())
  val state: StateFlow<State> = _state.asStateFlow()

  private var showing: Job? = null
  private var copying: Job? = null

  fun reveal() {
    if (showing?.isActive == true) return
    showing =
      scope.launch {
        _state.value = State(busy = true)
        try {
          val secret = fetch()
          _state.value = State(secret = secret)
          withTimeoutOrNull(REVEAL_MILLIS) {
            if (!secret.totpSecret.isNullOrEmpty()) keepCodeFresh()
            awaitCancellation()
          }
          _state.value = State()
        } catch (e: ApiException) {
          _state.value = State(error = e.message)
        }
      }
  }

  /** Hands the secret to [use] without putting it on screen. */
  fun borrow(use: (Secret) -> Unit) {
    val shown = _state.value.secret
    if (shown != null) return use(shown)
    if (copying?.isActive == true) return
    copying =
      scope.launch {
        _state.update { it.copy(error = null) }
        try {
          use(fetch())
        } catch (e: ApiException) {
          _state.update { it.copy(error = e.message) }
        }
      }
  }

  fun hide() {
    showing?.cancel()
    copying?.cancel()
    _state.value = State()
  }

  /** The server computes each code, so ask again when the current one runs out. */
  private suspend fun keepCodeFresh() {
    try {
      while (true) {
        val next = fetchTotp()
        val millis = next.remaining.coerceAtLeast(1) * 1000L
        _state.update { it.copy(code = Code(next.code, now() + millis)) }
        delay(millis)
      }
    } catch (e: ApiException) {
      _state.update { it.copy(code = null, error = e.message) }
    }
  }
}
