package com.biohazard786.warpkey.data

import kotlinx.coroutines.delay

sealed interface PasswordSignIn {
  class Done(val token: String) : PasswordSignIn

  /** The account has two-factor on; [cookie] goes back with the code. */
  class NeedsCode(val cookie: String) : PasswordSignIn
}

/** A WebAuthn challenge: [options] for the phone's authenticator, [cookie] to return with its answer. */
class Ceremony(val options: String, val cookie: String)

private const val SLOW_DOWN_SECONDS = 5

/** Polls until the code is approved on the web, and returns the session token. */
suspend fun WarpkeyApi.awaitApproval(code: DeviceCode): String {
  var interval = code.interval.coerceAtLeast(1)
  var left = code.expiresIn
  while (left > 0) {
    delay(interval * 1000L)
    left -= interval
    try {
      return deviceToken(code.deviceCode)
    } catch (e: ApiException) {
      when (e.code) {
        // A dropped connection while the user is over in the browser is worth another try.
        "authorization_pending",
        "NETWORK" -> {}
        "slow_down" -> interval += SLOW_DOWN_SECONDS
        "access_denied" -> throw ApiException(e.status, e.code, "The request was denied on the web.")
        "expired_token" -> break
        else -> throw e
      }
    }
  }
  throw ApiException(0, "expired_token", "The code ran out. Start again.")
}
