package dev.warpkey.ui.editor

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExposedDropdownMenu
import androidx.compose.material3.ExposedDropdownMenuAnchorType
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import dev.warpkey.R
import dev.warpkey.data.CredentialType
import dev.warpkey.data.Draft
import dev.warpkey.data.Input
import dev.warpkey.data.generatePassword
import dev.warpkey.ui.CardRow
import dev.warpkey.ui.ConnectedChoice
import dev.warpkey.ui.ErrorText
import dev.warpkey.ui.SectionTitle
import dev.warpkey.ui.vault.ConfirmDialog
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

private val LENGTHS = listOf(16, 20, 32)

@Composable
fun EditorScreen(vm: EditorViewModel, onClose: () -> Unit) {
  var discarding by remember { mutableStateOf(false) }
  val leave = {
    if (!vm.saving) {
      if (vm.changed) discarding = true else onClose()
    }
  }
  // Only intercept when there is something to lose, so predictive back still works otherwise.
  BackHandler(enabled = vm.changed || vm.saving) { leave() }
  LaunchedEffect(vm.saved) { if (vm.saved) onClose() }
  if (discarding) {
    ConfirmDialog("Discard changes?", "What you typed here will be lost.", "Discard", onClose, { discarding = false })
  }

  Scaffold(
    topBar = {
      TopAppBar(
        title = { Text(if (vm.isNew) "New credential" else "Edit credential") },
        navigationIcon = { IconButton(onClick = leave) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back") } },
        actions = {
          if (vm.saving) {
            LoadingIndicator(Modifier.padding(end = 12.dp).size(40.dp))
          } else {
            TextButton(onClick = vm::save, enabled = vm.draft != null) { Text("Save") }
          }
        },
      )
    }
  ) { padding ->
    Column(
      Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding).imePadding().verticalScroll(rememberScrollState()).padding(16.dp),
      verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
      ErrorText(vm.error)
      val draft = vm.draft
      when {
        draft != null -> Form(vm, draft)
        vm.error == null -> LoadingIndicator(Modifier.size(64.dp).align(Alignment.CenterHorizontally))
        else -> TextButton(onClick = vm::load) { Text("Try again") }
      }
    }
  }
}

@Composable
private fun Form(vm: EditorViewModel, draft: Draft) {
  val enabled = !vm.saving
  val full = Modifier.fillMaxWidth()
  TypePicker(draft.type, enabled) { type -> vm.edit { it.copy(type = type) } }
  OutlinedTextField(
    draft.title,
    { value -> vm.edit { it.copy(title = value) } },
    label = { Text("Title") },
    singleLine = true,
    enabled = enabled,
    modifier = full,
  )
  for (input in draft.type.inputs) {
    Field(
      input,
      label = if (input == Input.Url) draft.type.urlLabel else input.label,
      value = draft.value(input),
      enabled = enabled,
    ) { value ->
      vm.edit { it.with(input, value) }
    }
    if (input == Input.Password) Generator(enabled) { password -> vm.edit { it.with(Input.Password, password) } }
  }
  OutlinedTextField(
    draft.notes,
    { value -> vm.edit { it.copy(notes = value) } },
    label = { Text("Notes") },
    minLines = 3,
    enabled = enabled,
    keyboardOptions = KeyboardOptions(autoCorrectEnabled = false),
    modifier = full,
  )
  OutlinedTextField(
    draft.tags,
    { value -> vm.edit { it.copy(tags = value) } },
    label = { Text("Tags") },
    supportingText = { Text("Comma-separated, e.g. wordpress, production") },
    singleLine = true,
    enabled = enabled,
    modifier = full,
  )
  RotateBy(draft.rotateBy, enabled) { date -> vm.edit { it.copy(rotateBy = date) } }
  Attachments(vm, draft, enabled)
  if (draft.fields.isNotEmpty()) Text("Custom fields on this credential are kept as they are.")
}

@Composable
private fun TypePicker(selected: CredentialType, enabled: Boolean, onSelect: (CredentialType) -> Unit) {
  var open by remember { mutableStateOf(false) }
  ExposedDropdownMenuBox(expanded = open, onExpandedChange = { open = it && enabled }) {
    OutlinedTextField(
      selected.label,
      {},
      readOnly = true,
      enabled = enabled,
      label = { Text("Type") },
      trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(open) },
      modifier = Modifier.fillMaxWidth().menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable),
    )
    ExposedDropdownMenu(expanded = open, onDismissRequest = { open = false }) {
      for (type in CredentialType.entries - CredentialType.Other) {
        DropdownMenuItem(
          text = { Text(type.label) },
          onClick = {
            onSelect(type)
            open = false
          },
        )
      }
    }
  }
}

@Composable
private fun Field(input: Input, label: String, value: String, enabled: Boolean, onChange: (String) -> Unit) {
  var shown by remember { mutableStateOf(false) }
  val keyboard =
    when {
      input == Input.Url -> KeyboardOptions(keyboardType = KeyboardType.Uri, autoCorrectEnabled = false)
      // Password keyboards don't learn what's typed into them.
      input.masked -> KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false)
      else -> KeyboardOptions(autoCorrectEnabled = false)
    }
  OutlinedTextField(
    value,
    onChange,
    label = { Text(label) },
    singleLine = input.lines == 1,
    minLines = input.lines,
    enabled = enabled,
    keyboardOptions = keyboard,
    visualTransformation = if (input.masked && !shown) PasswordVisualTransformation() else VisualTransformation.None,
    trailingIcon =
      if (!input.masked) null
      else {
        {
          IconButton(onClick = { shown = !shown }) {
            Icon(
              painterResource(if (shown) R.drawable.ic_visibility_off else R.drawable.ic_visibility),
              contentDescription = if (shown) "Hide $label" else "Show $label",
            )
          }
        }
      },
    modifier = Modifier.fillMaxWidth(),
  )
}

@Composable
private fun Generator(enabled: Boolean, onGenerate: (String) -> Unit) {
  var length by remember { mutableIntStateOf(20) }
  var symbols by remember { mutableStateOf(true) }
  ConnectedChoice(LENGTHS, length, { "$it chars" }, { length = it })
  Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
    FilterChip(selected = symbols, onClick = { symbols = !symbols }, label = { Text("Symbols") })
    OutlinedButton(onClick = { onGenerate(generatePassword(length, symbols)) }, enabled = enabled) { Text("Generate password") }
  }
}

@Composable
private fun RotateBy(date: LocalDate?, enabled: Boolean, onChange: (LocalDate?) -> Unit) {
  var picking by remember { mutableStateOf(false) }
  Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
    OutlinedButton(onClick = { picking = true }, enabled = enabled) {
      Text(date?.let { "Rotate by ${it.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM))}" } ?: "Set a rotate-by date")
    }
    if (date != null) TextButton(onClick = { onChange(null) }, enabled = enabled) { Text("Clear") }
  }
  if (!picking) return
  // The picker speaks in UTC midnights, which is also how the date is stored.
  val state = rememberDatePickerState(initialSelectedDateMillis = date?.atStartOfDay(ZoneOffset.UTC)?.toInstant()?.toEpochMilli())
  DatePickerDialog(
    onDismissRequest = { picking = false },
    confirmButton = {
      TextButton(
        onClick = {
          state.selectedDateMillis?.let { onChange(Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate()) }
          picking = false
        }
      ) {
        Text("Set")
      }
    },
    dismissButton = { TextButton(onClick = { picking = false }) { Text("Cancel") } },
  ) {
    DatePicker(state)
  }
}

@Composable
private fun Attachments(vm: EditorViewModel, draft: Draft, enabled: Boolean) {
  val pick = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments(), vm::attach)
  SectionTitle("Files")
  draft.attachments.forEachIndexed { index, file ->
    CardRow(
      file.name,
      null,
      trailing = {
        IconButton(
          onClick = { vm.edit { it.copy(attachments = it.attachments.filterIndexed { at, _ -> at != index }) } },
          enabled = enabled,
        ) {
          Icon(Icons.Filled.Close, contentDescription = "Remove ${file.name}")
        }
      },
    )
  }
  OutlinedButton(onClick = { pick.launch(arrayOf("*/*")) }, enabled = enabled) { Text("Add files") }
}
