package com.biohazard786.warpkey.data

import android.annotation.SuppressLint
import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.GeneralSecurityException
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.spec.MGF1ParameterSpec
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.OAEPParameterSpec
import javax.crypto.spec.PSource
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

sealed interface Session {
  data object SignedOut : Session

  data object Locked : Session

  // Not a data class, so the token can't leak through toString().
  class Unlocked(val token: String) : Session
}

/**
 * The session token, encrypted with a Keystore key.
 *
 * With the app lock on (the default) that is an RSA key pair: anyone may encrypt with the public half,
 * so signing in needs no extra prompt, but the private half decrypts only straight after the user proves
 * it's them (biometric or screen lock). That check is the app lock: there is no way around it in code.
 * With the lock off, an AES key that needs no prompt keeps the token, so the app opens unlocked.
 */
class TokenStore(context: Context) {
  private val prefs = context.getSharedPreferences("session", Context.MODE_PRIVATE)

  private val _lockEnabled = MutableStateFlow(prefs.getBoolean(PREF_LOCK, true))
  val lockEnabled: StateFlow<Boolean> = _lockEnabled.asStateFlow()

  private val _session = MutableStateFlow(initial())
  val session: StateFlow<Session> = _session.asStateFlow()

  /** Null while locked or signed out. */
  val token: String?
    get() = (_session.value as? Session.Unlocked)?.token

  /** Keeps a new sign-in. Slow the first time (it makes a key), so not on the main thread. */
  fun save(token: String) {
    write(token, _lockEnabled.value)
    _session.value = Session.Unlocked(token)
  }

  /** Throws [KeyPermanentlyInvalidatedException] if the key is gone, e.g. the screen lock was removed. */
  fun decryptCipher(): Cipher {
    val key = keyStore().getKey(LOCKED_ALIAS, null) as? PrivateKey ?: throw KeyPermanentlyInvalidatedException()
    return Cipher.getInstance(RSA).apply { init(Cipher.DECRYPT_MODE, key, OAEP) }
  }

  /** [cipher] is a [decryptCipher] that has been through the biometric prompt. */
  fun unlock(cipher: Cipher) {
    _session.value = Session.Unlocked(read(cipher))
  }

  /** The token for one use, e.g. one autofill, leaving the app itself locked. */
  fun read(cipher: Cipher) = String(cipher.doFinal(blob()))

  /** Re-keeps the open session under the other kind of key. Turning the lock off should be confirmed first. */
  fun setLockEnabled(enabled: Boolean) {
    val token = token ?: return
    write(token, enabled)
    _lockEnabled.value = enabled
  }

  fun lock() {
    if (_lockEnabled.value && _session.value is Session.Unlocked) _session.value = Session.Locked
  }

  fun clear() {
    prefs.edit().remove(PREF_KEY).apply()
    keyStore().run {
      deleteEntry(LOCKED_ALIAS)
      deleteEntry(OPEN_ALIAS)
      deleteEntry("warpkey_session") // the key before this store's RSA pair
    }
    _session.value = Session.SignedOut
  }

  /** The server refused this token. A newer session is left alone. */
  fun invalidate(rejected: String) {
    if (token == rejected) clear()
  }

  private fun initial(): Session {
    if (!prefs.contains(PREF_KEY)) return Session.SignedOut
    if (_lockEnabled.value) return Session.Locked
    val forget = {
      prefs.edit().remove(PREF_KEY).apply()
      Session.SignedOut
    }
    val key = keyStore().getKey(OPEN_ALIAS, null) as? SecretKey ?: return forget()
    return try {
      val blob = blob()
      val cipher = Cipher.getInstance(AES).apply { init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, blob, 0, IV_SIZE)) }
      Session.Unlocked(String(cipher.doFinal(blob, IV_SIZE, blob.size - IV_SIZE)))
    } catch (_: GeneralSecurityException) {
      forget()
    }
  }

  @SuppressLint("ApplySharedPref") // see the commit below
  private fun write(token: String, locked: Boolean) {
    val blob =
      if (locked) {
        Cipher.getInstance(RSA).run {
          init(Cipher.ENCRYPT_MODE, newKeyPair(), OAEP)
          doFinal(token.toByteArray())
        }
      } else {
        Cipher.getInstance(AES).run {
          init(Cipher.ENCRYPT_MODE, newOpenKey())
          iv + doFinal(token.toByteArray())
        }
      }
    // commit, not apply: the old key goes next, so the new blob must be on disk first.
    prefs.edit().putString(PREF_KEY, Base64.encodeToString(blob, Base64.NO_WRAP)).putBoolean(PREF_LOCK, locked).commit()
    keyStore().deleteEntry(if (locked) OPEN_ALIAS else LOCKED_ALIAS)
  }

  private fun blob() = Base64.decode(prefs.getString(PREF_KEY, "").orEmpty(), Base64.NO_WRAP)

  private fun keyStore() = KeyStore.getInstance(KEYSTORE).apply { load(null) }

  /** Returns the public half, which encrypts without a prompt. */
  private fun newKeyPair() =
    KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA, KEYSTORE)
      .apply {
        initialize(
          KeyGenParameterSpec.Builder(LOCKED_ALIAS, KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(2048)
            .setDigests(KeyProperties.DIGEST_SHA256)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_RSA_OAEP)
            .setUserAuthenticationRequired(true)
            // Timeout 0: every decryption needs its own authentication.
            .setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG or KeyProperties.AUTH_DEVICE_CREDENTIAL)
            .build()
        )
      }
      .generateKeyPair()
      .public

  private fun newOpenKey(): SecretKey =
    KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
      .apply {
        init(
          KeyGenParameterSpec.Builder(OPEN_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        )
      }
      .generateKey()

  private companion object {
    const val KEYSTORE = "AndroidKeyStore"
    // Not the old "warpkey_session" (AES, per-use auth): a session kept under that one fails to unlock and signs in again.
    const val LOCKED_ALIAS = "warpkey_session_rsa"
    const val OPEN_ALIAS = "warpkey_session_open"
    const val PREF_KEY = "token"
    const val PREF_LOCK = "lock"
    const val RSA = "RSA/ECB/OAEPWithSHA-256AndMGF1Padding"
    const val AES = "AES/GCM/NoPadding"
    const val IV_SIZE = 12
    const val TAG_BITS = 128

    // Keystore's RSA decryption only does MGF1 with SHA-1, so both sides say so explicitly.
    val OAEP = OAEPParameterSpec("SHA-256", "MGF1", MGF1ParameterSpec.SHA1, PSource.PSpecified.DEFAULT)
  }
}
