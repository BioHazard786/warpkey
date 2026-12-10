package com.biohazard786.warpkey.autofill

import android.content.Context

/** Which credentials the user picked for each app, so an app without a web address gets them offered next time. */
class AutofillApps(context: Context) {
  private val prefs = context.getSharedPreferences("autofill-apps", Context.MODE_PRIVATE)

  fun credentialIds(packageName: String): Set<String> = prefs.getStringSet(packageName, null).orEmpty()

  fun remember(packageName: String, credentialId: String) =
    prefs.edit().putStringSet(packageName, credentialIds(packageName) + credentialId).apply()

  fun clear() = prefs.edit().clear().apply()
}
