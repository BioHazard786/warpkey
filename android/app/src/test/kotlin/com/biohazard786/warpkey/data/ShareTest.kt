package com.biohazard786.warpkey.data

import java.io.File
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertThrows
import org.junit.Before
import org.junit.Test

class ShareTest {
  // Written by the web's own code; share-crypto.test.ts checks the same file.
  private val vector = Json.parseToJsonElement(File("../../src/lib/share-vector.json").readText()).jsonObject
  private val server = MockWebServer()
  private lateinit var api: WarpkeyApi

  @Before fun start() {
    server.start()
    api = WarpkeyApi(server.url("/"), { "t" }, {}, userAgent = "test")
  }

  @After fun stop() = server.close()

  private fun JsonObject.text(key: String) = getValue(key).jsonPrimitive.content

  private fun open(ciphertext: String, iv: String, key: String): String {
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(
      Cipher.DECRYPT_MODE,
      SecretKeySpec(Base64.getUrlDecoder().decode(key), "AES"),
      GCMParameterSpec(128, Base64.getDecoder().decode(iv)),
    )
    return String(cipher.doFinal(Base64.getDecoder().decode(ciphertext)))
  }

  private fun reply(body: String) = server.enqueue(MockResponse.Builder().code(200).body(body).build())

  @Test fun theTextMatchesTheWebs() {
    val credential = vector.getValue("credential").jsonObject
    val secret = Json.decodeFromJsonElement(Secret.serializer(), vector.getValue("secret"))
    assertEquals(
      vector.text("plaintext"),
      shareText(credential.text("title"), credential.text("url"), credential.text("username"), secret),
    )
  }

  @Test fun theSameKeyAndIvGiveTheWebsCiphertext() {
    val sealed =
      sealShare(
        vector.text("plaintext"),
        Base64.getUrlDecoder().decode(vector.text("key")),
        Base64.getDecoder().decode(vector.text("iv")),
      )
    assertEquals(vector.text("ciphertext"), sealed.ciphertext)
    assertEquals(vector.text("key"), sealed.key)
  }

  @Test fun everyShareGetsAFreshUrlSafeKey() {
    val first = sealShare("same")
    val second = sealShare("same")
    assertNotEquals(first.key, second.key)
    assertNotEquals(first.iv, second.iv)
    assert(first.key.matches(Regex("[A-Za-z0-9_-]{43}")))
  }

  private val credential = Credential("c1", "p1", "Hosting", "login", "2026-01-01T00:00:00Z")

  @Test fun theLinkOpensWhatWasUploadedAndTheKeyNeverIs() = runTest {
    reply("""{"password":"hunter2","totpSecret":"JBSWY3DPEHPK3PXP"}""")
    reply("""{"id":"share-id","expiresAt":"2026-01-02T00:00:00Z"}""")
    val link = api.shareLink(credential, maxViews = 3, ttlMillis = 3_600_000)
    assertEquals("${api.origin}/s/share-id", link.substringBefore('#'))
    server.takeRequest()
    val upload = server.takeRequest()
    assertEquals("/api/v1/credentials/c1/shares", upload.url.encodedPath)
    val sent = upload.body!!.utf8()
    val body = Json.parseToJsonElement(sent).jsonObject
    val key = link.substringAfter('#')
    assertFalse(key in sent)
    assertEquals("3", body.text("maxViews"))
    assertEquals("Hosting\nPassword: hunter2", open(body.text("ciphertext"), body.text("iv"), key))
  }

  @Test fun anOversizedShareIsNeverUploaded() {
    reply("""{"notes":"${"x".repeat(80_000)}"}""")
    val error = assertThrows(ApiException::class.java) { runTest { api.shareLink(credential, 1, 3_600_000) } }
    assertEquals("TOO_LARGE", error.code)
    assertEquals(1, server.requestCount)
  }
}
