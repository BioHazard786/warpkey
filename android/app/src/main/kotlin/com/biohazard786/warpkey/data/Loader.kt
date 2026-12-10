package com.biohazard786.warpkey.data

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class Loaded<T>(val data: T? = null, val loading: Boolean = false, val error: String? = null)

/** A screen's worth of server data: shows what it has while it fetches again. */
class Loader<T>(initial: T? = null, private val fetch: suspend () -> T) : ViewModel() {
  private val _state = MutableStateFlow(Loaded(initial))
  val state: StateFlow<Loaded<T>> = _state.asStateFlow()

  private var job: Job? = null

  fun refresh() {
    if (job?.isActive != true) job = viewModelScope.launch { load() }
  }

  /** Runs a change, then reloads so the screen shows what the server now has. */
  fun change(action: suspend () -> Unit) {
    job?.cancel()
    job =
      viewModelScope.launch {
        // Clearing the old error lets the same message failing again show as new.
        _state.update { it.copy(loading = true, error = null) }
        try {
          action()
          load()
        } catch (e: ApiException) {
          fail(e)
        }
      }
  }

  private suspend fun load() {
    _state.update { it.copy(loading = true, error = null) }
    try {
      _state.value = Loaded(fetch())
    } catch (e: ApiException) {
      fail(e)
    }
  }

  // Access that was taken away must not keep showing what was loaded before.
  private fun fail(e: ApiException) =
    _state.update { Loaded(data = it.data.takeUnless { _ -> e.status == 403 || e.status == 404 }, error = e.message) }
}
