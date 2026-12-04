package dev.warpkey.ui.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.warpkey.App
import dev.warpkey.BuildConfig
import dev.warpkey.data.ApiException
import dev.warpkey.data.parseServerAddress
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

class ServerViewModel(private val app: App) : ViewModel() {
  data class State(val loading: Boolean = false, val error: String? = null)

  private val _state = MutableStateFlow(State())
  val state: StateFlow<State> = _state.asStateFlow()

  /** Saves the address only once something that identifies itself as Warpkey answers there. */
  fun connect(input: String) {
    if (_state.value.loading) return
    val server = parseServerAddress(input, BuildConfig.DEBUG)
    if (server == null) {
      _state.value = State(error = "Enter an https:// address, like vault.example.com.")
      return
    }
    _state.value = State(loading = true)
    viewModelScope.launch {
      try {
        if (app.api(server).config().app == "warpkey") {
          app.changeServer(server)
          _state.value = State()
        } else {
          _state.value = State(error = "That server isn't a Warpkey vault.")
        }
      } catch (e: ApiException) {
        _state.value = State(error = e.message)
      }
    }
  }
}
