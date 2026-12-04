package dev.warpkey.data

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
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
 * The session token, encrypted with a Keystore key that works only straight after the user proves
 * it's them (biometric or screen lock). That check is the app lock: there is no way around it in code.
 */
class TokenStore(context: Context) {
  private val prefs = context.getSharedPreferences("session", Context.MODE_PRIVATE)
  private val _session = MutableStateFlow(if (prefs.contains(PREF_KEY)) Session.Locked else Session.SignedOut)

  val session: StateFlow<Session> = _session.asStateFlow()

  /** Null while locked or signed out. */
  val token: String?
    get() = (_session.value as? Session.Unlocked)?.token

  /** For a new sign-in. Pass it through the biometric prompt before calling [save]. */
  fun encryptCipher(): Cipher = Cipher.getInstance(TRANSFORM).apply { init(Cipher.ENCRYPT_MODE, newKey()) }

  fun save(cipher: Cipher, token: String) {
    val blob = cipher.iv + cipher.doFinal(token.toByteArray())
    prefs.edit().putString(PREF_KEY, Base64.encodeToString(blob, Base64.NO_WRAP)).apply()
    _session.value = Session.Unlocked(token)
  }

  /** Throws [KeyPermanentlyInvalidatedException] if the key is gone, e.g. the screen lock was removed. */
  fun decryptCipher(): Cipher {
    val key = keyStore().getKey(ALIAS, null) as? SecretKey ?: throw KeyPermanentlyInvalidatedException()
    return Cipher.getInstance(TRANSFORM).apply {
      init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, blob(), 0, IV_SIZE))
    }
  }

  fun unlock(cipher: Cipher) {
    val blob = blob()
    _session.value = Session.Unlocked(String(cipher.doFinal(blob, IV_SIZE, blob.size - IV_SIZE)))
  }

  fun lock() {
    if (_session.value is Session.Unlocked) _session.value = Session.Locked
  }

  fun clear() {
    prefs.edit().remove(PREF_KEY).apply()
    keyStore().deleteEntry(ALIAS)
    _session.value = Session.SignedOut
  }

  /** The server refused this token. A newer session is left alone. */
  fun invalidate(rejected: String) {
    if (token == rejected) clear()
  }

  private fun blob() = Base64.decode(prefs.getString(PREF_KEY, "").orEmpty(), Base64.NO_WRAP)

  private fun keyStore() = KeyStore.getInstance(KEYSTORE).apply { load(null) }

  private fun newKey(): SecretKey =
    KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
      .apply {
        init(
          KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(true)
            // Timeout 0: every use needs its own authentication.
            .setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG or KeyProperties.AUTH_DEVICE_CREDENTIAL)
            .build()
        )
      }
      .generateKey()

  private companion object {
    const val KEYSTORE = "AndroidKeyStore"
    const val ALIAS = "warpkey_session"
    const val PREF_KEY = "token"
    const val TRANSFORM = "AES/GCM/NoPadding"
    const val IV_SIZE = 12
    const val TAG_BITS = 128
  }
}
