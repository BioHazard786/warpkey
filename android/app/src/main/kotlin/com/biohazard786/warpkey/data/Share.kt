package com.biohazard786.warpkey.data

import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

// Ports of share-crypto.ts and share-text.ts. The web page at /s/<id> must be able to read the result.

private const val MAX_SHARE_CIPHERTEXT = 100_000
private const val KEY_BYTES = 32
private const val IV_BYTES = 12
private const val TAG_BITS = 128

class SealedShare(val ciphertext: String, val iv: String, val key: String)

private fun random(size: Int) = ByteArray(size).also { SecureRandom().nextBytes(it) }

/** AES-256-GCM, with the tag appended to the ciphertext as WebCrypto does. [key] and [iv] are fixed only in tests. */
fun sealShare(plaintext: String, key: ByteArray = random(KEY_BYTES), iv: ByteArray = random(IV_BYTES)): SealedShare {
  val cipher = Cipher.getInstance("AES/GCM/NoPadding")
  cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(TAG_BITS, iv))
  val encoder = Base64.getEncoder()
  return SealedShare(
    ciphertext = encoder.encodeToString(cipher.doFinal(plaintext.toByteArray())),
    iv = encoder.encodeToString(iv),
    key = Base64.getUrlEncoder().withoutPadding().encodeToString(key),
  )
}

private fun line(label: String, value: String?): List<String> =
  when {
    value.isNullOrEmpty() -> emptyList()
    '\n' in value -> listOf("$label:", value)
    else -> listOf("$label: $value")
  }

/**
 * The plain text a recipient sees. Attachments and the TOTP seed are left out on purpose: a seed
 * would give a client permanent 2FA access, not a one-time look.
 */
fun shareText(title: String, url: String?, username: String?, secret: Secret): String =
  (listOf(title) +
      line("URL", url) +
      line("Username", username) +
      line("Password", secret.password) +
      line("API key", secret.apiKey) +
      line("Private key", secret.privateKey) +
      line("Environment", secret.env) +
      secret.fields.flatMap { line(it.label, it.value) } +
      line("Notes", secret.notes))
    .joinToString("\n")

/** Reveals (audited), encrypts on the phone and returns the link. The key lives only after the '#'. */
suspend fun WarpkeyApi.shareLink(credential: Credential, maxViews: Int, ttlMillis: Long): String {
  val sealed = sealShare(shareText(credential.title, credential.url, credential.username, reveal(credential.id)))
  if (sealed.ciphertext.length > MAX_SHARE_CIPHERTEXT) {
    throw ApiException(0, "TOO_LARGE", "This credential is too large to share. Remove some fields or notes, or share it another way.")
  }
  val id = createShare(credential.id, sealed, maxViews, ttlMillis)
  return "$origin/s/$id#${sealed.key}"
}
