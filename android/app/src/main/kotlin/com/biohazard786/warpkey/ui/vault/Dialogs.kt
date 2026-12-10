package com.biohazard786.warpkey.ui.vault

import android.content.Context
import android.content.Intent
import androidx.annotation.DrawableRes
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import com.biohazard786.warpkey.R
import com.biohazard786.warpkey.ui.ConnectedChoice
import com.biohazard786.warpkey.ui.Glyph
import com.biohazard786.warpkey.ui.ErrorText

private const val HOUR = 3_600_000L
private val VIEWS = listOf(1, 3, 10)
private val EXPIRY = listOf(HOUR to "1 hour", 24 * HOUR to "24 hours", 7 * 24 * HOUR to "7 days")

/** Asks before something that changes or destroys data. */
@Composable
fun ConfirmDialog(
  title: String,
  text: String,
  action: String,
  onConfirm: () -> Unit,
  onDismiss: () -> Unit,
  @DrawableRes icon: Int? = null,
) {
  AlertDialog(
    onDismissRequest = onDismiss,
    icon = icon?.let { { Glyph(it) } },
    title = { Text(title) },
    text = { Text(text) },
    confirmButton = {
      TextButton(
        onClick = {
          onDismiss()
          onConfirm()
        }
      ) {
        Text(action)
      }
    },
    dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
  )
}

/** The system share sheet, for a link that should go to someone else. */
fun Context.offer(link: String, title: String = "Send share link") {
  val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, link)
  startActivity(Intent.createChooser(send, title))
}

@Composable
fun ShareDialog(
  title: String,
  share: CredentialViewModel.Share,
  onCreate: (maxViews: Int, ttlMillis: Long) -> Unit,
  onOffered: () -> Unit,
  onCopy: (String) -> Unit,
  onDismiss: () -> Unit,
) {
  val context = LocalContext.current
  var views by remember { mutableIntStateOf(VIEWS.first()) }
  var expiry by remember { mutableLongStateOf(EXPIRY[1].first) }
  val link = share.link

  LaunchedEffect(link) {
    if (link != null && !share.offered) {
      onOffered()
      context.offer(link)
    }
  }

  AlertDialog(
    // A finished link can't be shown again, so a stray tap outside mustn't throw it away.
    onDismissRequest = { if (link == null) onDismiss() },
    icon = { Glyph(if (link == null) R.drawable.ic_share else R.drawable.ic_link) },
    title = { Text("Share $title") },
    text = {
      Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (link == null) {
          Text("A link for someone outside the team. The secret is encrypted on this phone and the key stays in the link.")
          Text("Allowed views", style = MaterialTheme.typography.labelLarge)
          ConnectedChoice(VIEWS, views, { it.toString() }, { views = it })
          Text("Expires after", style = MaterialTheme.typography.labelLarge)
          ConnectedChoice(EXPIRY.map { it.first }, expiry, { value -> EXPIRY.first { it.first == value }.second }, { expiry = it })
          ErrorText(share.error)
        } else {
          SelectionContainer {
            Text(
              link,
              fontFamily = FontFamily.Monospace,
              style = MaterialTheme.typography.bodySmall,
              modifier = Modifier.background(MaterialTheme.colorScheme.surfaceContainerHighest, MaterialTheme.shapes.medium).padding(12.dp),
            )
          }
          Text("Send it now: the key isn't stored anywhere, so this link can't be shown again. Attachments and 2FA seeds aren't included.")
        }
      }
    },
    confirmButton = {
      if (link == null) {
        TextButton(onClick = { onCreate(views, expiry) }, enabled = !share.busy) {
          if (share.busy) LoadingIndicator(Modifier.size(24.dp)) else Text("Create link")
        }
      } else {
        TextButton(onClick = { onCopy(link) }) { Text("Copy") }
        TextButton(onClick = { context.offer(link) }) { Text("Send") }
      }
    },
    dismissButton = { TextButton(onClick = onDismiss) { Text(if (link == null) "Cancel" else "Done") } },
  )
}
