package com.biohazard786.warpkey.ui

import android.content.Context
import android.hardware.biometrics.BiometricManager.Authenticators
import android.hardware.biometrics.BiometricPrompt
import android.os.CancellationSignal
import javax.crypto.Cipher
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine

sealed interface AuthResult {
  class Success(val cipher: Cipher) : AuthResult

  data object Cancelled : AuthResult

  class Failed(val message: String) : AuthResult
}

/** Asks for a fingerprint, face or the screen lock, and unlocks [cipher] for one use. */
suspend fun authenticate(activity: Context, title: String, cipher: Cipher): AuthResult =
  suspendCancellableCoroutine { continuation ->
    val signal = CancellationSignal()
    continuation.invokeOnCancellation { signal.cancel() }
    val callback =
      object : BiometricPrompt.AuthenticationCallback() {
        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
          val unlocked = result.cryptoObject?.cipher
          continuation.resume(
            if (unlocked == null) AuthResult.Failed("Couldn't unlock secure storage.") else AuthResult.Success(unlocked)
          )
        }

        override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
          val dismissed =
            errorCode == BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED ||
              errorCode == BiometricPrompt.BIOMETRIC_ERROR_CANCELED
          continuation.resume(if (dismissed) AuthResult.Cancelled else AuthResult.Failed(errString.toString()))
        }
      }
    BiometricPrompt.Builder(activity)
      .setTitle(title)
      .setAllowedAuthenticators(Authenticators.BIOMETRIC_STRONG or Authenticators.DEVICE_CREDENTIAL)
      .build()
      .authenticate(BiometricPrompt.CryptoObject(cipher), signal, activity.mainExecutor, callback)
  }
