package com.biohazard786.warpkey.ui

import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import android.os.PersistableBundle
import android.widget.Toast
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private const val CLEAR_AFTER_MILLIS = 30_000L

/** Copies without previews or history where Android allows it, and wipes the clipboard 30s later. */
class SecretClipboard(private val context: Context, private val scope: CoroutineScope) {
  private var clearing: Job? = null

  fun copy(label: String, value: String) {
    val manager = context.getSystemService(ClipboardManager::class.java)
    val clip = ClipData.newPlainText(label, value)
    clip.description.extras = PersistableBundle().apply { putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true) }
    manager.setPrimaryClip(clip)
    // Android 13 and later confirm copies themselves.
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
      Toast.makeText(context, "Copied", Toast.LENGTH_SHORT).show()
    }
    clearing?.cancel()
    // shortcut: a frozen or killed process clears late or never; move to an alarm if that happens in practice.
    clearing =
      scope.launch {
        delay(CLEAR_AFTER_MILLIS)
        manager.clearPrimaryClip()
      }
  }
}
