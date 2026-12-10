package com.biohazard786.warpkey.data

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Calls [lock] once [timeoutMillis] pass without a [touch]. */
class SessionLock(
  private val scope: CoroutineScope,
  private val now: () -> Long,
  private val timeoutMillis: Long,
  private val lock: () -> Unit,
) {
  private var lastActive = now()
  private var timer: Job? = null

  fun touch() {
    lastActive = now()
    if (timer?.isActive == true) return
    timer =
      scope.launch {
        while (true) {
          val left = lastActive + timeoutMillis - now()
          if (left <= 0) break
          delay(left)
        }
        lock()
      }
  }

  /** Timers don't run while the process is frozen, so re-check when coming back. */
  fun check() {
    if (now() - lastActive >= timeoutMillis) lock()
  }
}
