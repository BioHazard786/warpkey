package com.biohazard786.warpkey.autofill

import android.content.Intent
import android.os.Bundle
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.service.autofill.Dataset
import android.view.WindowManager
import android.view.autofill.AutofillId
import android.view.autofill.AutofillManager
import android.view.autofill.AutofillValue
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.IntentCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import com.biohazard786.warpkey.App
import com.biohazard786.warpkey.BuildConfig
import com.biohazard786.warpkey.R
import com.biohazard786.warpkey.data.ApiException
import com.biohazard786.warpkey.data.SearchCredential
import com.biohazard786.warpkey.data.Session
import com.biohazard786.warpkey.data.WarpkeyApi
import com.biohazard786.warpkey.data.find
import com.biohazard786.warpkey.ui.AuthResult
import com.biohazard786.warpkey.ui.EmptyState
import com.biohazard786.warpkey.ui.ErrorText
import com.biohazard786.warpkey.ui.Glyph
import com.biohazard786.warpkey.ui.IconAction
import com.biohazard786.warpkey.ui.ThinProgress
import com.biohazard786.warpkey.ui.authenticate
import com.biohazard786.warpkey.ui.group
import com.biohazard786.warpkey.ui.theme.WarpkeyTheme
import com.biohazard786.warpkey.ui.vault.CredentialRow
import java.security.GeneralSecurityException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/**
 * Opened when a Warpkey suggestion is tapped: unlock, pick a credential if none was matched, reveal it on the server
 * (so it is audited) and hand the values back to the system to fill. Nothing outlives this screen.
 */
class AutofillActivity : ComponentActivity() {
  private val app
    get() = application as App

  private val caller by lazy { intent.getStringExtra(EXTRA_CALLER).orEmpty() }

  // Shown on the prompt and the picker, so a lookalike app is easier to spot.
  private val target by lazy {
    intent.getStringExtra(EXTRA_DOMAIN)
      ?: runCatching { packageManager.run { getApplicationLabel(getApplicationInfo(caller, 0)).toString() } }.getOrDefault(caller)
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (BuildConfig.SECURE_WINDOW) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    enableEdgeToEdge()
    lifecycleScope.launch {
      // The prompt needs a visible activity.
      lifecycle.currentStateFlow.first { it == Lifecycle.State.RESUMED }
      val token = token() ?: return@launch cancel()
      val api = app.api(token = { token })
      val id = intent.getStringExtra(EXTRA_CREDENTIAL) ?: pick(api)?.id ?: return@launch cancel()
      fill(api, id)
    }
  }

  /** The session token for this one fill. The app itself stays locked. */
  private suspend fun token(): String? {
    val tokens = app.tokens
    if (!tokens.lockEnabled.value) return tokens.token
    return try {
      when (val result = authenticate(this, "Fill into $target", tokens.decryptCipher())) {
        is AuthResult.Success -> tokens.read(result.cipher)
        AuthResult.Cancelled -> null
        is AuthResult.Failed -> null.also { toast(result.message) }
      }
    } catch (_: KeyPermanentlyInvalidatedException) {
      tokens.clear()
      null.also { toast("Sign in to Warpkey again.") }
    } catch (_: GeneralSecurityException) {
      null.also { toast("Couldn't unlock Warpkey.") }
    }
  }

  private suspend fun pick(api: WarpkeyApi): SearchCredential? {
    val picked = CompletableDeferred<SearchCredential?>()
    setContent {
      val theme by app.settings.theme.collectAsStateWithLifecycle()
      val dynamicColor by app.settings.dynamicColor.collectAsStateWithLifecycle()
      WarpkeyTheme(theme, dynamicColor) {
        Surface(Modifier.fillMaxSize()) { Picker(app, api, target) { picked.complete(it) } }
      }
    }
    return picked.await()?.also { if (!isBrowser(caller)) app.autofillApps.remember(caller, it.id) }
  }

  @Suppress("DEPRECATION") // The replacements need API 33; these work on every version.
  private suspend fun fill(api: WarpkeyApi, id: String) {
    val secret =
      try {
        api.reveal(id)
      } catch (e: ApiException) {
        return cancel(e.message)
      }
    val username =
      app.searchCache.read()?.credentials?.find { it.id == id }?.username ?: runCatching { api.credential(id).username }.getOrNull()
    val values = ids(EXTRA_USERNAMES).map { it to username } + ids(EXTRA_PASSWORDS).map { it to secret.password }
    val filled = values.mapNotNull { (field, value) -> value?.takeIf { it.isNotEmpty() }?.let { field to it } }
    if (filled.isEmpty()) return cancel("This credential has no username or password.")
    val dataset =
      Dataset.Builder(presentation("Warpkey")).apply { filled.forEach { (field, value) -> setValue(field, AutofillValue.forText(value)) } }.build()
    setResult(RESULT_OK, Intent().putExtra(AutofillManager.EXTRA_AUTHENTICATION_RESULT, dataset))
    finish()
  }

  private fun ids(extra: String): List<AutofillId> =
    IntentCompat.getParcelableArrayListExtra(intent, extra, AutofillId::class.java).orEmpty()

  private fun cancel(message: String? = null) {
    message?.let(::toast)
    setResult(RESULT_CANCELED)
    finish()
  }

  private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_LONG).show()

  companion object {
    const val EXTRA_CREDENTIAL = "credential"
    const val EXTRA_CALLER = "caller"
    const val EXTRA_DOMAIN = "domain"
    const val EXTRA_USERNAMES = "usernames"
    const val EXTRA_PASSWORDS = "passwords"
  }
}

@Composable
private fun Picker(app: App, api: WarpkeyApi, target: String, onPick: (SearchCredential?) -> Unit) {
  var index by remember { mutableStateOf(app.searchCache.read()) }
  var error by remember { mutableStateOf<String?>(null) }
  var query by rememberSaveable { mutableStateOf("") }
  val results = remember(index, query) { index?.find(query)?.filter { it.fillable() }.orEmpty() }

  LaunchedEffect(Unit) {
    try {
      val fresh = api.searchIndex()
      index = fresh
      app.searchCache.write(fresh) { app.tokens.session.value != Session.SignedOut }
    } catch (e: ApiException) {
      error = e.message
    }
  }
  BackHandler { onPick(null) }

  LazyColumn(Modifier.fillMaxSize().safeDrawingPadding().imePadding(), contentPadding = PaddingValues(16.dp)) {
    item {
      Row(verticalAlignment = Alignment.CenterVertically) {
        IconAction(R.drawable.ic_close, "Cancel") { onPick(null) }
        Text("Fill into $target", style = MaterialTheme.typography.titleLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
      }
    }
    item {
      OutlinedTextField(
        query,
        { query = it },
        Modifier.fillMaxWidth().padding(vertical = 8.dp),
        placeholder = { Text("Search the vault") },
        leadingIcon = { Glyph(R.drawable.ic_search) },
        singleLine = true,
      )
    }
    item { ErrorText(error) }
    when {
      index == null -> if (error == null) item { ThinProgress(Modifier.fillMaxWidth()) }
      results.isEmpty() -> item { EmptyState(R.drawable.ic_search, "Nothing matches", "Only credentials with a password can be filled.") }
    }
    group(null, results, key = { it.id }) { item, shapes ->
      CredentialRow(shapes, item.title, item.type, listOfNotNull(item.projectName, item.username).joinToString(" · "), item.needsRotation) {
        onPick(item)
      }
    }
  }
}
