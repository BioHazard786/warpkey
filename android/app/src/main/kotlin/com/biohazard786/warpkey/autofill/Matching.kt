package com.biohazard786.warpkey.autofill

import android.text.InputType
import com.biohazard786.warpkey.data.Input
import com.biohazard786.warpkey.data.SearchCredential
import com.biohazard786.warpkey.data.SearchIndex
import com.biohazard786.warpkey.data.credentialType
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

enum class FieldKind {
  Username,
  Password,
}

/** What a text field holds, from the hints an app or web page gives about it. Null when it's neither. */
fun fieldKind(
  hints: List<String>,
  inputType: Int,
  htmlType: String? = null,
  autocomplete: String? = null,
  idEntry: String? = null,
  hint: String? = null,
): FieldKind? {
  val declared = (hints + listOfNotNull(autocomplete)).map { it.lowercase() }
  if (declared.any { "password" in it }) return FieldKind.Password
  if (declared.any { "username" in it || "email" in it }) return FieldKind.Username

  when (htmlType?.lowercase()) {
    "password" -> return FieldKind.Password
    "email" -> return FieldKind.Username
  }

  val variation = inputType and InputType.TYPE_MASK_VARIATION
  when (inputType and InputType.TYPE_MASK_CLASS) {
    InputType.TYPE_CLASS_TEXT ->
      when (variation) {
        InputType.TYPE_TEXT_VARIATION_PASSWORD,
        InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD,
        InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD -> return FieldKind.Password
        InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS,
        InputType.TYPE_TEXT_VARIATION_WEB_EMAIL_ADDRESS -> return FieldKind.Username
      }
    InputType.TYPE_CLASS_NUMBER -> if (variation == InputType.TYPE_NUMBER_VARIATION_PASSWORD) return FieldKind.Password
  }

  // Last resort: the view's resource name or placeholder text.
  val words = listOfNotNull(idEntry, hint).joinToString(" ").lowercase()
  return when {
    "pass" in words -> FieldKind.Password
    listOf("user", "email", "login").any { it in words } -> FieldKind.Username
    else -> null
  }
}

/**
 * Splits text fields, in screen order, into the ones to fill with the username and with the password.
 * A form that names no username field gets the unnamed field just before its first password field.
 */
fun <T> pickFields(fields: List<Pair<T, FieldKind?>>): Pair<List<T>, List<T>> {
  val passwords = fields.filter { it.second == FieldKind.Password }.map { it.first }
  var usernames = fields.filter { it.second == FieldKind.Username }.map { it.first }
  if (usernames.isEmpty() && passwords.isNotEmpty()) {
    val before = fields.takeWhile { it.second != FieldKind.Password }
    usernames = listOfNotNull(before.lastOrNull()?.takeIf { it.second == null }?.first)
  }
  return usernames to passwords
}

/**
 * The site an address belongs to, so app.example.com and example.com/login match. Null if it isn't a web address.
 * [topDomain] is a parameter only because OkHttp's suffix list loads from Android assets, which JVM tests lack.
 */
fun siteOf(address: String?, topDomain: (HttpUrl) -> String? = HttpUrl::topPrivateDomain): String? {
  val text = address?.trim()?.takeIf { it.isNotEmpty() } ?: return null
  val url = (if ("://" in text) text else "https://$text").toHttpUrlOrNull() ?: return null
  return topDomain(url) ?: url.host
}

/** Credentials with a password to fill: logins, servers and the like, but not API keys or notes. */
fun SearchCredential.fillable(): Boolean = !archived && Input.Password in credentialType(type).inputs

fun SearchIndex.forSite(domain: String, site: (String?) -> String? = ::siteOf): List<SearchCredential> {
  val wanted = site(domain) ?: return emptyList()
  return credentials.filter { it.fillable() && site(it.url) == wanted }
}
