package com.biohazard786.warpkey.ui.auth

import android.content.Context
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CreatePasswordRequest
import androidx.credentials.CreatePublicKeyCredentialRequest
import androidx.credentials.CreatePublicKeyCredentialResponse
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetPasswordOption
import androidx.credentials.GetPublicKeyCredentialOption
import androidx.credentials.PasswordCredential
import androidx.credentials.PublicKeyCredential
import androidx.credentials.exceptions.CreateCredentialCancellationException
import androidx.credentials.exceptions.CreateCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException
import androidx.credentials.exceptions.GetCredentialUnsupportedException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential

/** What the user chose from the system's sign-in sheet. Not data classes: these hold secrets. */
sealed interface Picked {
  class Password(val email: String, val password: String) : Picked

  class Passkey(val response: String) : Picked

  class Google(val idToken: String) : Picked
}

/** The system sheet failed; the message is fit to show. */
open class CredentialFailure(message: String) : Exception(message)

/** The sheet had nothing to offer. */
class NothingSaved : CredentialFailure("Nothing saved on this phone can sign you in here yet.")

/** This phone has no Credential Manager provider (no Play services, or one turned off). */
class CredentialUnavailable : CredentialFailure("This phone can't show the sign-in sheet.")

/** The passkeys and saved passwords this phone has for the server. Null if dismissed. */
suspend fun pickSignIn(activity: Context, passkeyOptions: String): Picked? =
  pick(activity, GetCredentialRequest(listOf(GetPublicKeyCredentialOption(passkeyOptions), GetPasswordOption())))

/**
 * The Credential Manager sheet with this phone's Google accounts. With none on the phone, Google's own
 * "Sign in with Google" dialog instead, which can add one. Null if dismissed.
 */
suspend fun pickGoogle(activity: Context, googleClientId: String, nonce: String): Picked? {
  val accounts =
    GetGoogleIdOption.Builder()
      .setServerClientId(googleClientId)
      .setFilterByAuthorizedAccounts(false)
      .setAutoSelectEnabled(false)
      .setNonce(nonce)
      .build()
  return try {
    pick(activity, GetCredentialRequest(listOf(accounts)))
  } catch (_: NothingSaved) {
    pick(activity, GetCredentialRequest(listOf(GetSignInWithGoogleOption.Builder(googleClientId).setNonce(nonce).build())))
  }
}

private suspend fun pick(activity: Context, request: GetCredentialRequest): Picked? {
  val credential =
    try {
      CredentialManager.create(activity).getCredential(activity, request).credential
    } catch (_: GetCredentialCancellationException) {
      return null
    } catch (_: NoCredentialException) {
      throw NothingSaved()
    } catch (_: GetCredentialProviderConfigurationException) {
      throw CredentialUnavailable()
    } catch (_: GetCredentialUnsupportedException) {
      throw CredentialUnavailable()
    } catch (e: GetCredentialException) {
      throw CredentialFailure(e.errorMessage?.toString() ?: "The sign-in sheet failed.")
    }
  return when {
    credential is PasswordCredential -> Picked.Password(credential.id, credential.password)
    credential is PublicKeyCredential -> Picked.Passkey(credential.authenticationResponseJson)
    credential is CustomCredential && credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL ->
      Picked.Google(GoogleIdTokenCredential.createFrom(credential.data).idToken)
    else -> throw CredentialFailure("That kind of sign-in isn't supported.")
  }
}

/** Offers the password manager a copy. Declining, or having none, is fine. */
suspend fun offerToSave(activity: Context, email: String, password: String) {
  try {
    CredentialManager.create(activity).createCredential(activity, CreatePasswordRequest(email, password))
  } catch (_: CreateCredentialException) {
    // Saving is a convenience; sign-in carries on.
  }
}

/** Creates a passkey for [options] and returns the authenticator's answer. Null if dismissed. */
suspend fun createPasskey(activity: Context, options: String): String? =
  try {
    val response = CredentialManager.create(activity).createCredential(activity, CreatePublicKeyCredentialRequest(options))
    (response as CreatePublicKeyCredentialResponse).registrationResponseJson
  } catch (_: CreateCredentialCancellationException) {
    null
  } catch (e: CreateCredentialException) {
    throw CredentialFailure(e.errorMessage?.toString() ?: "This phone couldn't create a passkey.")
  }

/** Stops providers from silently signing the next person back into this account. */
suspend fun forgetCredentialState(context: Context) {
  runCatching { CredentialManager.create(context).clearCredentialState(ClearCredentialStateRequest()) }
}
