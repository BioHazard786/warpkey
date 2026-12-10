package com.biohazard786.warpkey.data

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class SecretSessionTest {
  private var reveals = 0
  private var codes = 0
  private var failTotp = false

  private fun TestScope.session(totpSecret: String? = null, latency: Long = 0) =
    SecretSession(
      backgroundScope,
      { currentTime },
      {
        delay(latency)
        reveals++
        Secret(password = "hunter2", totpSecret = totpSecret)
      },
      {
        if (failTotp) throw ApiException(400, "INVALID_INPUT", "bad secret")
        Totp("code${++codes}", remaining = 10)
      },
    )

  @Test fun aRevealedSecretIsDroppedAfterAMinute() = runTest {
    val session = session()
    session.reveal()
    runCurrent()
    assertEquals("hunter2", session.state.value.secret?.password)
    advanceTimeBy(60_001)
    assertNull(session.state.value.secret)
  }

  @Test fun hidingDropsTheSecretAndStopsAskingForCodes() = runTest {
    val session = session(totpSecret = "ABC")
    session.reveal()
    runCurrent()
    session.hide()
    advanceTimeBy(30_000)
    assertNull(session.state.value.secret)
    assertNull(session.state.value.code)
    assertEquals(1, codes)
  }

  @Test fun aReplyArrivingAfterHideNeverShows() = runTest {
    val session = session(latency = 500)
    session.reveal()
    advanceTimeBy(100)
    session.hide()
    advanceTimeBy(1_000)
    assertNull(session.state.value.secret)
  }

  @Test fun codesAreRefetchedWhenTheyExpire() = runTest {
    val session = session(totpSecret = "ABC")
    session.reveal()
    runCurrent()
    assertEquals("code1", session.state.value.code?.value)
    assertEquals(10_000L, session.state.value.code?.expiresAt)
    advanceTimeBy(10_001)
    assertEquals("code2", session.state.value.code?.value)
  }

  @Test fun aFailedCodeLeavesTheSecretOnScreen() = runTest {
    failTotp = true
    val session = session(totpSecret = "ABC")
    session.reveal()
    runCurrent()
    assertEquals("hunter2", session.state.value.secret?.password)
    assertEquals("bad secret", session.state.value.error)
  }

  @Test fun borrowingNeverPutsTheSecretOnScreen() = runTest {
    val session = session()
    var copied: String? = null
    session.borrow { copied = it.primary }
    runCurrent()
    assertEquals("hunter2", copied)
    assertNull(session.state.value.secret)
  }

  @Test fun borrowingAShownSecretDoesNotRevealTwice() = runTest {
    val session = session()
    session.reveal()
    runCurrent()
    session.borrow {}
    runCurrent()
    assertEquals(1, reveals)
  }
}
