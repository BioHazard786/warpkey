package com.biohazard786.warpkey.data

import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

private val DEV_HOSTS = setOf("localhost", "127.0.0.1", "10.0.2.2")

/** A self-hosted server, reduced to its origin (what BETTER_AUTH_URL names). Null if unusable. */
fun parseServerAddress(input: String, allowCleartext: Boolean): HttpUrl? {
  val text = input.trim()
  val url = (if ("://" in text) text else "https://$text").toHttpUrlOrNull() ?: return null
  val safe = url.isHttps || (allowCleartext && url.host in DEV_HOSTS)
  if (!safe || url.username.isNotEmpty() || url.password.isNotEmpty()) return null
  return url.newBuilder().encodedPath("/").query(null).fragment(null).build()
}

val HttpUrl.origin: String
  get() = toString().removeSuffix("/")
