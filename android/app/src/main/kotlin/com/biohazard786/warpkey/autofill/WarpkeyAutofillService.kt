package com.biohazard786.warpkey.autofill

import android.app.PendingIntent
import android.app.assist.AssistStructure
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.CancellationSignal
import android.service.autofill.AutofillService
import android.service.autofill.Dataset
import android.service.autofill.FillCallback
import android.service.autofill.FillRequest
import android.service.autofill.FillResponse
import android.service.autofill.SaveCallback
import android.service.autofill.SaveRequest
import android.view.View
import android.view.autofill.AutofillId
import android.widget.RemoteViews
import androidx.core.net.toUri
import com.biohazard786.warpkey.App
import com.biohazard786.warpkey.R
import com.biohazard786.warpkey.data.SearchCredential
import com.biohazard786.warpkey.data.Session

/** The login fields of one screen, and the website it shows if it's a browser. */
class LoginForm(val usernames: List<AutofillId>, val passwords: List<AutofillId>, val webDomain: String?)

fun AssistStructure.loginForm(): LoginForm? {
  val fields = mutableListOf<Pair<AutofillId, FieldKind?>>()
  var webDomain: String? = null
  fun walk(node: AssistStructure.ViewNode) {
    if (webDomain == null) webDomain = node.webDomain?.takeIf { it.isNotBlank() }
    val id = node.autofillId
    if (id != null && node.autofillType == View.AUTOFILL_TYPE_TEXT && node.visibility == View.VISIBLE && node.isEnabled) {
      val html = node.htmlInfo?.attributes.orEmpty()
      fun attr(name: String) = html.firstOrNull { it.first == name }?.second
      val kind = fieldKind(node.autofillHints?.toList().orEmpty(), node.inputType, attr("type"), attr("autocomplete"), node.idEntry, node.hint)
      fields += id to kind
    }
    for (i in 0 until node.childCount) walk(node.getChildAt(i))
  }
  for (i in 0 until windowNodeCount) walk(getWindowNodeAt(i).rootViewNode)
  val (usernames, passwords) = pickFields(fields)
  return if (usernames.isEmpty() && passwords.isEmpty()) null else LoginForm(usernames, passwords, webDomain)
}

/**
 * Whether [packageName] opens web links. Only a browser's word on which site it shows is trusted: any other app
 * could claim to be your bank's website.
 */
fun Context.isBrowser(packageName: String): Boolean =
  packageManager
    .queryIntentActivities(
      Intent(Intent.ACTION_VIEW, "https://example.com".toUri()).addCategory(Intent.CATEGORY_BROWSABLE),
      PackageManager.MATCH_ALL,
    )
    .any { it.activityInfo.packageName == packageName }

fun Context.presentation(text: String) =
  RemoteViews(packageName, R.layout.autofill_item).apply { setTextViewText(R.id.text, text) }

/**
 * Offers matching credentials as locked suggestions: picking one opens [AutofillActivity], which asks for the
 * fingerprint, fetches the secret from the server (audited) and only then fills it. Nothing secret is offered here.
 */
class WarpkeyAutofillService : AutofillService() {
  private val app
    get() = application as App

  override fun onFillRequest(request: FillRequest, cancellationSignal: CancellationSignal, callback: FillCallback) {
    val structure = request.fillContexts.last().structure
    val caller = structure.activityComponent.packageName
    val form = structure.loginForm()
    if (caller == packageName || form == null || app.tokens.session.value == Session.SignedOut) return callback.onSuccess(null)

    val domain = form.webDomain?.takeIf { isBrowser(caller) }
    val index = app.searchCache.read()
    val matches =
      when {
        index == null -> emptyList()
        domain != null -> index.forSite(domain)
        // Remembering an app only makes sense outside browsers, which show every site.
        else -> app.autofillApps.credentialIds(caller).let { ids -> index.credentials.filter { it.id in ids && it.fillable() } }
      }

    val response = FillResponse.Builder()
    matches.sortedBy { it.title.lowercase() }.forEachIndexed { i, credential ->
      response.addDataset(dataset(form, caller, domain, credential, i))
    }
    response.addDataset(dataset(form, caller, domain, null, matches.size))
    callback.onSuccess(response.build())
  }

  // Not offered: saving new logins is done in the app.
  override fun onSaveRequest(request: SaveRequest, callback: SaveCallback) = callback.onSuccess()

  @Suppress("DEPRECATION") // The replacements need API 33; these work on every version.
  private fun dataset(form: LoginForm, caller: String, domain: String?, credential: SearchCredential?, requestCode: Int): Dataset {
    val label = credential?.let { listOfNotNull(it.title, it.username).joinToString(" · ") } ?: "Search Warpkey"
    val intent =
      Intent(this, AutofillActivity::class.java)
        .putExtra(AutofillActivity.EXTRA_CREDENTIAL, credential?.id)
        .putExtra(AutofillActivity.EXTRA_CALLER, caller)
        .putExtra(AutofillActivity.EXTRA_DOMAIN, domain)
        .putParcelableArrayListExtra(AutofillActivity.EXTRA_USERNAMES, ArrayList(form.usernames))
        .putParcelableArrayListExtra(AutofillActivity.EXTRA_PASSWORDS, ArrayList(form.passwords))
    // Mutable: the system adds the screen's structure to it. Explicit, so that is safe.
    val pending = PendingIntent.getActivity(this, requestCode, intent, PendingIntent.FLAG_CANCEL_CURRENT or PendingIntent.FLAG_MUTABLE)
    return Dataset.Builder(presentation(label))
      .apply { (form.usernames + form.passwords).forEach { setValue(it, null) } }
      .setAuthentication(pending.intentSender)
      .build()
  }
}
