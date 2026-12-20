package com.biohazard786.warpkey.data

import kotlinx.coroutines.test.runTest
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Before
import org.junit.Test

class WarpkeyApiTest {
  private val server = MockWebServer()
  private var token: String? = null
  private val rejected = mutableListOf<String>()
  private lateinit var api: WarpkeyApi

  @Before fun start() {
    server.start()
    api = WarpkeyApi(server.url("/"), { token }, rejected::add, userAgent = "Warpkey/test (Android 16) Mobile")
  }

  @After fun stop() = server.close()

  private fun reply(code: Int, body: String = "", headers: Map<String, String> = emptyMap()) {
    val response = MockResponse.Builder().code(code).body(body)
    headers.forEach { (name, value) -> response.addHeader(name, value) }
    server.enqueue(response.build())
  }

  private fun failure(block: suspend () -> Unit): ApiException =
    assertThrows(ApiException::class.java) { runTest { block() } }

  private val me = """{"email":"a@x.com","id":"u1","image":null,"name":"A","role":"owner","extra":1}"""

  @Test fun signInReturnsTheHeaderTokenAndSendsItsOrigin() = runTest {
    reply(200, """{"token":"raw"}""", mapOf("set-auth-token" to "signed.token"))
    assertEquals("signed.token", (api.signIn("a@x.com", "pass \"quoted\"") as PasswordSignIn.Done).token)
    val request = server.takeRequest()
    assertEquals("/api/auth/sign-in/email", request.url.encodedPath)
    assertEquals(api.origin, request.headers["Origin"])
    assertEquals("Warpkey/test (Android 16) Mobile", request.headers["User-Agent"])
    assertNull(request.headers["Authorization"])
    assertEquals("""{"email":"a@x.com","password":"pass \"quoted\""}""", request.body?.utf8())
  }

  @Test fun signInSurfacesTheServersMessage() {
    reply(401, """{"code":"INVALID_EMAIL_OR_PASSWORD","message":"Invalid email or password"}""")
    val error = failure { api.signIn("a@x.com", "nope") }
    assertEquals("INVALID_EMAIL_OR_PASSWORD", error.code)
    assertEquals("Invalid email or password", error.message)
    // A wrong password is not an expired session.
    assertEquals(emptyList<String>(), rejected)
  }

  @Test fun authedCallsSendTheBearerToken() = runTest {
    token = "t1"
    reply(200, me)
    assertEquals(Me("a@x.com", "u1", null, "A", "owner"), api.me())
    assertEquals("Bearer t1", server.takeRequest().headers["Authorization"])
  }

  @Test fun a401ReportsTheTokenThatWasRejected() {
    token = "stale"
    reply(401, """{"code":"UNAUTHORIZED","message":"Please sign in."}""")
    assertEquals(401, failure { api.me() }.status)
    assertEquals(listOf("stale"), rejected)
  }

  @Test fun aLockedAppNeverCallsTheServer() {
    assertEquals("LOCKED", failure { api.me() }.code)
    assertEquals(0, server.requestCount)
    assertEquals(emptyList<String>(), rejected)
  }

  @Test fun redirectsAreNotFollowedSoCredentialsStayPut() {
    reply(307, headers = mapOf("Location" to "https://evil.example/collect"))
    assertEquals(307, failure { api.signIn("a@x.com", "secret") }.status)
    assertEquals(1, server.requestCount)
  }

  @Test fun aPageThatIsNotWarpkeyIsExplained() {
    reply(200, "<!doctype html>")
    assertEquals("BAD_RESPONSE", failure { api.config() }.code)
  }

  @Test fun anUnreachableServerIsExplained() {
    server.close()
    assertEquals("NETWORK", failure { api.config() }.code)
  }

  @Test fun revealingIsAPostThatReadsTheSecret() = runTest {
    token = "t1"
    reply(200, """{"password":"hunter2","fields":[{"label":"PIN","value":"1234"}]}""")
    val secret = api.reveal("c1")
    assertEquals("hunter2", secret.primary)
    assertEquals("PIN", secret.fields.single().label)
    val request = server.takeRequest()
    assertEquals("POST", request.method)
    assertEquals("/api/v1/credentials/c1/reveal", request.url.encodedPath)
  }

  @Test fun revokingASessionDeletesIt() = runTest {
    token = "t1"
    reply(200, """{"ok":true}""")
    api.revokeSession("s9")
    val request = server.takeRequest()
    assertEquals("DELETE", request.method)
    assertEquals("/api/v1/sessions/s9", request.url.encodedPath)
  }

  @Test fun editsAndDeletesUseTheirOwnVerbs() = runTest {
    token = "t1"
    reply(200, """{"ok":true}""")
    reply(200, """{"ok":true}""")
    api.updateCredential("c1", Draft(title = "x").body(Draft()))
    api.deleteCredential("c1")
    val patch = server.takeRequest()
    assertEquals("PATCH", patch.method)
    assertEquals("/api/v1/credentials/c1", patch.url.encodedPath)
    assertEquals("""{"patch":{"title":"x","type":"login","url":"","username":"","tags":[]}}""", patch.body?.utf8())
    assertEquals("DELETE", server.takeRequest().method)
  }

  @Test fun auditPagesWithBeforeAndReadsEntries() = runTest {
    token = "t1"
    reply(200, """[{"action":"credential.reveal","actorId":"u1","actorName":"A","createdAt":"2026-12-04T17:53:52.000Z","id":21,"ip":null,"meta":null}]""")
    assertEquals(listOf(AuditEntry(21, "credential.reveal", "2026-12-04T17:53:52.000Z", "A", "u1")), api.audit(before = 22))
    val request = server.takeRequest()
    assertEquals("/api/v1/audit", request.url.encodedPath)
    assertEquals("22", request.url.queryParameter("before"))
  }

  @Test fun accessChangesUseTheRightMethodsPathsAndBodies() = runTest {
    token = "t1"
    repeat(4) { reply(200, "null") }
    api.changeRole("u2", "admin")
    api.setProjectMember("p1", "u2", "editor")
    api.grant("c1", "u2", "viewer")
    api.revokeGrant("c1", "u2")
    val sent = List(4) { server.takeRequest() }.map { Triple(it.method, it.url.encodedPath, it.body?.utf8().orEmpty()) }
    assertEquals(
      listOf(
        Triple("PATCH", "/api/v1/members/u2", """{"role":"admin"}"""),
        Triple("PUT", "/api/v1/projects/p1/members/u2", """{"role":"editor","expiresAt":null}"""),
        Triple("PUT", "/api/v1/credentials/c1/grants/u2", """{"permission":"viewer"}"""),
        Triple("DELETE", "/api/v1/credentials/c1/grants/u2", ""),
      ),
      sent,
    )
  }

  @Test fun projectAccessReadsTheServersShape() = runTest {
    token = "t1"
    reply(
      200,
      """{"access":{"createdBy":"u1","members":[{"userId":"u2","name":"B","email":"b@x.com","role":"viewer"}],
        "grants":[{"credentialId":"c1","credentialTitle":"DB","userId":"u3","name":"C","email":"c@x.com","permission":"editor"}]},
        "users":[{"id":"u2","name":"B","email":"b@x.com","role":null}]}""",
    )
    val detail = api.projectAccess("p1")
    assertEquals("u1", detail.access.createdBy)
    assertEquals(ProjectMember("u2", "B", "b@x.com", "viewer"), detail.access.members.single())
    assertEquals("DB", detail.access.grants.single().credentialTitle)
    assertEquals(Person("u2", "B", "b@x.com"), detail.users.single())
  }
}
