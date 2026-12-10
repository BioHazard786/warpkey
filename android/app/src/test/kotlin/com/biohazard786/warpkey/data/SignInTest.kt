package com.biohazard786.warpkey.data

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class SignInTest {
  private val server = MockWebServer()
  private lateinit var api: WarpkeyApi

  @Before fun start() {
    server.start()
    api = WarpkeyApi(server.url("/"), { "t1" }, {}, userAgent = "test")
  }

  @After fun stop() = server.close()

  private fun reply(code: Int, body: String = "{}", vararg headers: Pair<String, String>) {
    val response = MockResponse.Builder().code(code).body(body)
    headers.forEach { (name, value) -> response.addHeader(name, value) }
    server.enqueue(response.build())
  }

  private fun RecordedRequest.json() = Json.parseToJsonElement(body!!.utf8()).jsonObject

  private fun refusal(error: String) = reply(400, """{"error":"$error","error_description":"d"}""")

  private val code = DeviceCode("secret-device-code", "BCDFGHJK", expiresIn = 600, interval = 5)

  @Test fun aTwoFactorChallengeKeepsItsCookieAndIgnoresTheDeadToken() = runTest {
    reply(
      200,
      """{"twoFactorRedirect":true}""",
      "set-auth-token" to "dead.token",
      "Set-Cookie" to "better-auth.session_token=; Max-Age=0; Path=/",
      "Set-Cookie" to "better-auth.two_factor=abc.sig; HttpOnly; Path=/",
    )
    val step = api.signIn("a@x.com", "pass") as PasswordSignIn.NeedsCode
    assertEquals("better-auth.two_factor=abc.sig", step.cookie)

    reply(200, "{}", "set-auth-token" to "real.token")
    assertEquals("real.token", api.verifySecondFactor(step.cookie, "123456", backup = false))
    server.takeRequest()
    val verify = server.takeRequest()
    assertEquals("/api/auth/two-factor/verify-totp", verify.url.encodedPath)
    assertEquals("better-auth.two_factor=abc.sig", verify.headers["Cookie"])
    assertEquals(api.origin, verify.headers["Origin"])
    assertEquals("123456", verify.json().getValue("code").jsonPrimitive.content)
  }

  @Test fun backupCodesGoToTheirOwnEndpoint() = runTest {
    reply(200, "{}", "set-auth-token" to "t")
    api.verifySecondFactor("c=1", "abc", backup = true)
    assertEquals("/api/auth/two-factor/verify-backup-code", server.takeRequest().url.encodedPath)
  }

  @Test fun aPasskeyAnswerReturnsTheChallengesCookie() = runTest {
    reply(200, """{"challenge":"x"}""", "Set-Cookie" to "better-auth.passkey=p.sig; Path=/")
    val ceremony = api.passkeyChallenge()
    assertEquals("""{"challenge":"x"}""", ceremony.options)
    reply(200, "{}", "set-auth-token" to "t")
    api.signInWithPasskey("""{"id":"cred"}""", ceremony.cookie)
    server.takeRequest()
    val verify = server.takeRequest()
    assertEquals("better-auth.passkey=p.sig", verify.headers["Cookie"])
    // The authenticator's JSON goes as an object, not as a string of JSON.
    assertEquals("cred", verify.json().getValue("response").jsonObject.getValue("id").jsonPrimitive.content)
  }

  @Test fun googleSendsItsTokenWithTheNonceItWasAskedFor() = runTest {
    reply(200, "{}", "set-auth-token" to "t")
    api.signInWithGoogle("id.token", "n0nce")
    val body = server.takeRequest().json()
    assertEquals("google", body.getValue("provider").jsonPrimitive.content)
    assertEquals("n0nce", body.getValue("idToken").jsonObject.getValue("nonce").jsonPrimitive.content)
  }

  @Test fun approvalPollsUntilSomeoneSaysYes() = runTest {
    refusal("authorization_pending")
    refusal("slow_down")
    reply(200, """{"access_token":"granted","token_type":"Bearer"}""")
    assertEquals("granted", api.awaitApproval(code))
    // 5s, 5s, then slowed to 10s.
    assertEquals(20_000L, currentTime)
    val request = server.takeRequest().json()
    assertEquals("secret-device-code", request.getValue("device_code").jsonPrimitive.content)
    assertEquals("warpkey-android", request.getValue("client_id").jsonPrimitive.content)
  }

  @Test fun aDeniedRequestStopsAtOnce() {
    refusal("access_denied")
    val error = assertThrows(ApiException::class.java) { runTest { api.awaitApproval(code) } }
    assertEquals("The request was denied on the web.", error.message)
    assertEquals(1, server.requestCount)
  }

  @Test fun pollingGivesUpWhenTheCodeRunsOut() {
    repeat(3) { refusal("authorization_pending") }
    val error = assertThrows(ApiException::class.java) { runTest { api.awaitApproval(DeviceCode("d", "u", expiresIn = 15, interval = 5)) } }
    assertEquals("expired_token", error.code)
    assertEquals(3, server.requestCount)
  }

  @Test fun anOlderServerSimplyOffersLess() = runTest {
    reply(200, """{"app":"warpkey","needsSetup":false}""")
    val config = api.config()
    assertEquals(false, config.deviceAuth || config.passkeys)
  }
}
