package com.biohazard786.warpkey.ui.editor

import android.net.Uri
import android.provider.OpenableColumns
import android.widget.Toast
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.biohazard786.warpkey.App
import com.biohazard786.warpkey.data.ApiException
import com.biohazard786.warpkey.data.AttachmentFile
import com.biohazard786.warpkey.data.Draft
import com.biohazard786.warpkey.data.MAX_ATTACHMENTS
import com.biohazard786.warpkey.data.MAX_ATTACHMENT_BYTES
import com.biohazard786.warpkey.data.WarpkeyApi
import com.biohazard786.warpkey.data.readAtMost
import java.io.IOException
import java.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * The create and edit form. Unlike a revealed credential, the draft survives leaving the app, since
 * filling it in means fetching values from elsewhere. It stays in memory only, behind the app lock.
 */
class EditorViewModel(
  private val app: App,
  private val api: WarpkeyApi,
  private val projectId: String,
  private val credentialId: String?,
) : ViewModel() {
  val isNew = credentialId == null

  // Compose state, not a flow: text fields need their value back within the same frame.
  var draft by mutableStateOf<Draft?>(null)
    private set

  var saving by mutableStateOf(false)
    private set

  var saved by mutableStateOf(false)
    private set

  var error by mutableStateOf<String?>(null)
    private set

  private var original = Draft()
  private var loading = false

  val changed: Boolean
    get() = draft.let { it != null && it != original }

  init {
    load()
  }

  /** Editing starts from the current secret, so it's revealed (and audited) like any other view. */
  fun load() {
    if (loading || draft != null) return
    val id = credentialId
    if (id == null) {
      draft = original
      return
    }
    loading = true
    error = null
    viewModelScope.launch {
      try {
        original = Draft.of(api.credential(id), api.reveal(id))
        draft = original
      } catch (e: ApiException) {
        error = e.message
      } finally {
        loading = false
      }
    }
  }

  fun edit(change: (Draft) -> Draft) {
    draft = draft?.let(change)
    // Whatever was wrong may be fixed now; saving checks again.
    error = null
  }

  fun save() {
    val current = draft ?: return
    if (saving || saved) return
    if (current.title.isBlank()) {
      error = "Title is required."
      return
    }
    saving = true
    error = null
    viewModelScope.launch {
      try {
        if (credentialId == null) {
          api.createCredential(projectId, current.body())
        } else {
          api.updateCredential(credentialId, current.body(original))
        }
        saved = true
      } catch (e: ApiException) {
        error = e.message
      } finally {
        saving = false
      }
    }
  }

  fun attach(files: List<Uri>) {
    viewModelScope.launch {
      for (uri in files) {
        if ((draft?.attachments?.size ?: return@launch) >= MAX_ATTACHMENTS) {
          tell("At most $MAX_ATTACHMENTS files per credential.")
          break
        }
        val file = withContext(Dispatchers.IO) { read(uri) }
        if (file == null) {
          tell("Couldn't attach that file. Each one must be at most ${MAX_ATTACHMENT_BYTES / 1024} KB.")
        } else {
          edit { it.copy(attachments = it.attachments + file) }
        }
      }
    }
  }

  private fun read(uri: Uri): AttachmentFile? =
    try {
      val resolver = app.contentResolver
      val name =
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
          if (it.moveToFirst()) it.getString(0) else null
        }
      resolver.openInputStream(uri)?.use { stream ->
        stream.readAtMost(MAX_ATTACHMENT_BYTES)?.let {
          AttachmentFile(
            data = Base64.getEncoder().encodeToString(it),
            name = name?.takeLast(200)?.ifBlank { null } ?: "file",
            mime = resolver.getType(uri)?.take(100) ?: "application/octet-stream",
          )
        }
      }
    } catch (_: IOException) {
      null
    } catch (_: SecurityException) {
      null
    }

  private fun tell(message: String) = Toast.makeText(app, message, Toast.LENGTH_LONG).show()
}
