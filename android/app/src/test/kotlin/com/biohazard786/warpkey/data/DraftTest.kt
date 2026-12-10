package com.biohazard786.warpkey.data

import java.io.ByteArrayInputStream
import java.time.LocalDate
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DraftTest {
  private val credential =
    Credential("c", "p", "Admin", "login", "2026-01-01T00:00:00Z", username = "root", tags = listOf("a", "b"), rotateBy = "2027-03-05T00:00:00.000Z")

  private val secret =
    Secret(
      password = "old",
      notes = "n",
      fields = listOf(CustomField("PIN", "1234")),
      attachments = listOf(AttachmentFile("aGk=", "a.txt", "text/plain")),
    )

  private val original = Draft.of(credential, secret)

  @Test fun anExistingCredentialFillsTheForm() {
    assertEquals(CredentialType.Login, original.type)
    assertEquals("root", original.value(Input.Username))
    assertEquals("old", original.value(Input.Password))
    assertEquals("a, b", original.tags)
    assertEquals(LocalDate.of(2027, 3, 5), original.rotateBy)
  }

  @Test fun renamingLeavesTheSecretAndDateAlone() {
    val patch = original.copy(title = " New ").body(original)
    assertEquals("New", patch.getValue("title").jsonPrimitive.content)
    assertFalse("secret" in patch)
    assertFalse("rotateBy" in patch)
  }

  @Test fun changingASecretKeepsWhatTheFormCannotShow() {
    val sealed = original.with(Input.Password, "new").body(original).getValue("secret").jsonObject
    assertEquals("new", sealed.getValue("password").jsonPrimitive.content)
    assertEquals("n", sealed.getValue("notes").jsonPrimitive.content)
    assertEquals("PIN", sealed.getValue("fields").jsonArray.single().jsonObject.getValue("label").jsonPrimitive.content)
    assertEquals("text/plain", sealed.getValue("attachments").jsonArray.single().jsonObject.getValue("mime").jsonPrimitive.content)
    // Empty values are left out: the server accepts a missing key, not a null.
    assertFalse("apiKey" in sealed)
  }

  @Test fun removingAFileResealsTheSecret() {
    val sealed = original.copy(attachments = emptyList()).body(original).getValue("secret").jsonObject
    assertFalse("attachments" in sealed)
  }

  @Test fun clearingTheDateSaysSoExplicitly() {
    assertEquals(JsonNull, original.copy(rotateBy = null).body(original)["rotateBy"])
  }

  @Test fun aNewCredentialSendsEverything() {
    val body = Draft(type = CredentialType.Note, title = "t", tags = " x ,, y ").body()
    assertEquals("note", body.getValue("type").jsonPrimitive.content)
    assertEquals(listOf("x", "y"), body.getValue("tags").jsonArray.map { it.jsonPrimitive.content })
    assertEquals(JsonNull, body["rotateBy"])
    assertTrue(body.getValue("secret").jsonObject.isEmpty())
  }

  @Test fun aDraftNeverPrintsItsSecrets() = assertEquals("Draft", original.toString())

  @Test fun rolesCoverTheOnesBelowThem() {
    assertTrue(atLeast("manager", "editor"))
    assertTrue(atLeast("editor", "editor"))
    assertFalse(atLeast("viewer", "editor"))
    assertFalse(atLeast(null, "viewer"))
  }

  @Test fun filesOverTheLimitAreRefused() {
    assertArrayEquals(byteArrayOf(1, 2, 3), ByteArrayInputStream(byteArrayOf(1, 2, 3)).readAtMost(3))
    assertNull(ByteArrayInputStream(byteArrayOf(1, 2, 3, 4)).readAtMost(3))
  }
}
