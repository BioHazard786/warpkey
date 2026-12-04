package dev.warpkey.ui.vault

import android.net.Uri
import android.os.SystemClock
import android.provider.DocumentsContract
import android.util.Base64
import android.widget.Toast
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.warpkey.App
import dev.warpkey.data.ApiException
import dev.warpkey.data.SecretSession
import dev.warpkey.data.WarpkeyApi
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class CredentialViewModel(private val app: App, private val api: WarpkeyApi, private val id: String) : ViewModel() {
  val secrets = SecretSession(viewModelScope, SystemClock::elapsedRealtime, { api.reveal(id) }, { api.totp(id) })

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
