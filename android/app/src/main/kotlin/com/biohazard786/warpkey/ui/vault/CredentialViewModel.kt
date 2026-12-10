package com.biohazard786.warpkey.ui.vault

import android.net.Uri
import android.os.SystemClock
import android.provider.DocumentsContract
import android.util.Base64
import android.widget.Toast
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.biohazard786.warpkey.App
import com.biohazard786.warpkey.data.ApiException
import com.biohazard786.warpkey.data.Credential
import com.biohazard786.warpkey.data.SecretSession
import com.biohazard786.warpkey.data.WarpkeyApi
import com.biohazard786.warpkey.data.shareLink
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class CredentialViewModel(private val app: App, private val api: WarpkeyApi, private val id: String) : ViewModel() {
  /** The share dialog; null while it's closed. Not a data class: the link carries the key. */
  class Share(val busy: Boolean = false, val link: String? = null, val error: String? = null, val offered: Boolean = false)

  val secrets = SecretSession(viewModelScope, SystemClock::elapsedRealtime, { api.reveal(id) }, { api.totp(id) })

  private val _share = MutableStateFlow<Share?>(null)
  val share: StateFlow<Share?> = _share.asStateFlow()
  private var sharing: Job? = null

  private val _deleted = MutableStateFlow(false)
  val deleted: StateFlow<Boolean> = _deleted.asStateFlow()

  fun openShare() {
    _share.value = Share()
  }

  fun closeShare() {
    sharing?.cancel()
    _share.value = null
  }

  fun createShare(credential: Credential, maxViews: Int, ttlMillis: Long) {
    if (sharing?.isActive == true) return
    _share.value = Share(busy = true)
    sharing =
      viewModelScope.launch {
        _share.value =
          try {
            Share(link = api.shareLink(credential, maxViews, ttlMillis))
          } catch (e: ApiException) {
            Share(error = e.message)
          }
      }
  }

  /** The share sheet has been shown once; don't pop it up again by itself. */
  fun offered() = _share.update { it?.let { share -> Share(link = share.link, offered = true) } }

  fun delete() {
    viewModelScope.launch {
      try {
        api.deleteCredential(id)
        _deleted.value = true
      } catch (e: ApiException) {
        tell(e.message)
      }
    }
  }

  suspend fun restore(versionId: Long) {
    secrets.hide()
    api.restoreVersion(versionId)
  }

  fun copy(label: String, value: String) = app.clipboard.copy(label, value)

  fun tell(message: String?) = Toast.makeText(app, message, Toast.LENGTH_LONG).show()

  /** Fetches one attachment into the document the user just created. */
  fun save(index: Int, target: Uri) {
    // The app's scope: leaving the screen mustn't strand an empty file.
    app.scope.launch {
      val message =
        try {
          val file = api.attachment(id, index)
          withContext(Dispatchers.IO) {
            val stream = app.contentResolver.openOutputStream(target) ?: throw IOException("No stream")
            stream.use { it.write(Base64.decode(file.data, Base64.DEFAULT)) }
          }
          "Saved ${file.name}"
        } catch (e: ApiException) {
          discard(target)
          e.message
        } catch (_: IOException) {
          discard(target)
          "Couldn't save the file."
        }
      tell(message)
    }
  }

  private suspend fun discard(target: Uri) {
    withContext(Dispatchers.IO) { runCatching { DocumentsContract.deleteDocument(app.contentResolver, target) } }
  }
}
