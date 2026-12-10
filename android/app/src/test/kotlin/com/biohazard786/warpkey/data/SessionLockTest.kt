package com.biohazard786.warpkey.data

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class SessionLockTest {
  private var locks = 0
  private var frozenFor = 0L

  // The clock can run ahead of the timers, as it does while a process is frozen in the background.
  private fun TestScope.lock() = SessionLock(backgroundScope, { currentTime + frozenFor }, 1_000) { locks++ }

  @Test fun locksAfterTheTimeoutWithoutActivity() = runTest {
    lock().touch()
    advanceTimeBy(999)
    runCurrent()
    assertEquals(0, locks)
    advanceTimeBy(2)
    assertEquals(1, locks)
  }

  @Test fun activityPushesTheDeadlineBack() = runTest {
    val lock = lock()
    lock.touch()
    advanceTimeBy(800)
    lock.touch()
    advanceTimeBy(800)
    assertEquals(0, locks)
    advanceTimeBy(300)
    assertEquals(1, locks)
  }

  @Test fun checkLocksAtOnceWhenTimePassedUnnoticed() = runTest {
    val lock = lock()
    lock.touch()
    lock.check()
    assertEquals(0, locks)
    frozenFor = 5_000
    lock.check()
    assertEquals(1, locks)
  }
}
