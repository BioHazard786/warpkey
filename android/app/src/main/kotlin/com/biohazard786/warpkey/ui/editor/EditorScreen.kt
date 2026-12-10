package com.biohazard786.warpkey.ui.editor

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExposedDropdownMenu
import androidx.compose.material3.ExposedDropdownMenuAnchorType
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.ScrollField
import androidx.compose.material3.ScrollFieldDefaults
import androidx.compose.material3.rememberScrollFieldState
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import com.biohazard786.warpkey.R
import com.biohazard786.warpkey.data.CredentialType
import com.biohazard786.warpkey.data.Draft
import com.biohazard786.warpkey.data.Input
import com.biohazard786.warpkey.data.generatePassword
import com.biohazard786.warpkey.ui.BackButton
import com.biohazard786.warpkey.ui.ErrorText
import com.biohazard786.warpkey.ui.Glyph
import com.biohazard786.warpkey.ui.IconAction
import com.biohazard786.warpkey.ui.ListRow
import com.biohazard786.warpkey.ui.RowGroup
import com.biohazard786.warpkey.ui.SectionHeader
import com.biohazard786.warpkey.ui.vault.ConfirmDialog
import com.biohazard786.warpkey.ui.vault.icon
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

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
    ConfirmDialog("Discard changes?", "What you typed here will be lost.", "Discard", onClose, { discarding = false }, R.drawable.ic_delete)
  }

  Scaffold(
    topBar = {
      TopAppBar(
        title = { Text(if (vm.isNew) "New credential" else "Edit credential", style = MaterialTheme.typography.titleLargeEmphasized) },
        navigationIcon = { BackButton(leave) },
        actions = {
          if (vm.saving) {
            LoadingIndicator(Modifier.padding(end = 12.dp).size(40.dp))
          } else {
            Button(
              onClick = vm::save,
              enabled = vm.draft != null,
              shapes = ButtonDefaults.shapes(),
              modifier = Modifier.padding(end = 8.dp),
            ) {
              Glyph(R.drawable.ic_check, modifier = Modifier.size(ButtonDefaults.IconSize))
              Spacer(Modifier.width(ButtonDefaults.IconSpacing))
              Text("Save")
            }
          }
        },
      )
    }
  ) { padding ->
    Column(
      Modifier.fillMaxSize()
        .padding(padding)
        .consumeWindowInsets(padding)
        .imePadding()
        .verticalScroll(rememberScrollState())
        .padding(start = 16.dp, end = 16.dp, bottom = 32.dp),
      verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
      ErrorText(vm.error)
      val draft = vm.draft
      when {
        draft != null -> Form(vm, draft)
        vm.error == null -> LoadingIndicator(Modifier.padding(top = 64.dp).size(72.dp).align(Alignment.CenterHorizontally))
        else -> TextButton(onClick = vm::load) { Text("Try again") }
      }
    }
  }
}

@Composable
private fun Form(vm: EditorViewModel, draft: Draft) {
  val enabled = !vm.saving
  val full = Modifier.fillMaxWidth()
  SectionHeader("Details")
  TypePicker(draft.type, enabled) { type -> vm.edit { it.copy(type = type) } }
  OutlinedTextField(
    draft.title,
    { value -> vm.edit { it.copy(title = value) } },
    label = { Text("Title") },
    singleLine = true,
    enabled = enabled,
    modifier = full,
  )
  if (draft.type.inputs.isNotEmpty()) SectionHeader("Sign-in")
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
  SectionHeader("Organize")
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
    leadingIcon = { Glyph(R.drawable.ic_sell) },
    supportingText = { Text("Comma-separated, e.g. wordpress, production") },
    singleLine = true,
    enabled = enabled,
    modifier = full,
  )
  RotateBy(draft.rotateBy, enabled) { date -> vm.edit { it.copy(rotateBy = date) } }
  Attachments(vm, draft, enabled)
  if (draft.fields.isNotEmpty()) {
    Text(
      "Custom fields on this credential are kept as they are.",
      style = MaterialTheme.typography.bodySmall,
      color = MaterialTheme.colorScheme.onSurfaceVariant,
      modifier = Modifier.padding(start = 16.dp),
    )
  }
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
      leadingIcon = { Glyph(selected.icon()) },
      trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(open) },
      modifier = Modifier.fillMaxWidth().menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable),
    )
    ExposedDropdownMenu(expanded = open, onDismissRequest = { open = false }) {
      for (type in CredentialType.entries - CredentialType.Other) {
        DropdownMenuItem(
          text = { Text(type.label) },
          leadingIcon = { Glyph(type.icon()) },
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
      if (!input.masked) {
        null
      } else {
        {
          IconAction(
            if (shown) R.drawable.ic_visibility_off else R.drawable.ic_visibility,
            if (shown) "Hide $label" else "Show $label",
          ) {
            shown = !shown
          }
        }
      },
    modifier = Modifier.fillMaxWidth(),
  )
}

private const val MIN_LENGTH = 12
private const val MAX_LENGTH = 64

/** Makes a fresh password on this phone; nothing about it goes to the server until saved. */
@Composable
private fun Generator(enabled: Boolean, onGenerate: (String) -> Unit) {
  val length = rememberScrollFieldState(itemCount = MAX_LENGTH - MIN_LENGTH + 1, index = 20 - MIN_LENGTH)
  var symbols by remember { mutableStateOf(true) }
  val colors = ScrollFieldDefaults.colors()
  Row(
    Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceContainer, MaterialTheme.shapes.extraLarge).padding(16.dp),
    horizontalArrangement = Arrangement.spacedBy(16.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    ScrollField(
      state = length,
      contentDescription = "Password length",
      modifier = Modifier.size(width = 88.dp, height = 132.dp),
      enabled = enabled,
      fieldAccessibilityDescription = { "${it + MIN_LENGTH} characters" },
    ) { index, selected, _ ->
      Box(Modifier.fillMaxHeight(), contentAlignment = Alignment.Center) {
        Text(
          "${index + MIN_LENGTH}",
          // Thick for the pick, thin for the rest of the wheel.
          style = if (selected) MaterialTheme.typography.displaySmallEmphasized else MaterialTheme.typography.headlineLarge,
          color = if (selected) colors.selectedContentColor else colors.contentColor,
        )
      }
    }
    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
      Text("Generate a password", style = MaterialTheme.typography.titleMediumEmphasized)
      Text("Characters long. Scroll to change.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
      FilterChip(
        selected = symbols,
        onClick = { symbols = !symbols },
        label = { Text("Symbols") },
        leadingIcon = if (symbols) ({ Glyph(R.drawable.ic_check, modifier = Modifier.size(FilterChipDefaults.IconSize)) }) else null,
      )
      FilledTonalButton(
        onClick = { onGenerate(generatePassword(length.selectedOption + MIN_LENGTH, symbols)) },
        enabled = enabled,
        shapes = ButtonDefaults.shapes(),
      ) {
        Glyph(R.drawable.ic_password, modifier = Modifier.size(ButtonDefaults.IconSize))
        Spacer(Modifier.width(ButtonDefaults.IconSpacing))
        Text("Generate")
      }
    }
  }
}

@Composable
private fun RotateBy(date: LocalDate?, enabled: Boolean, onChange: (LocalDate?) -> Unit) {
  var picking by remember { mutableStateOf(false) }
  ListRow(
    ListItemDefaults.segmentedShapes(0, 1),
    date?.let { "Rotate by ${it.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM))}" } ?: "Rotate-by date",
    if (date == null) "Get a reminder to change this secret" else null,
    onClick = { if (enabled) picking = true },
    leading = { Glyph(R.drawable.ic_schedule) },
    trailing = if (date != null) ({ IconAction(R.drawable.ic_close, "Clear the date", enabled) { onChange(null) } }) else null,
  )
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
  SectionHeader("Files")
  if (draft.attachments.isNotEmpty()) {
    RowGroup {
      draft.attachments.forEachIndexed { index, file ->
        ListRow(
          ListItemDefaults.segmentedShapes(index, draft.attachments.size),
          file.name,
          leading = { Glyph(R.drawable.ic_attach_file) },
          trailing = {
            IconAction(R.drawable.ic_close, "Remove ${file.name}", enabled) {
              vm.edit { it.copy(attachments = it.attachments.filterIndexed { at, _ -> at != index }) }
            }
          },
        )
      }
    }
  }
  OutlinedButton(onClick = { pick.launch(arrayOf("*/*")) }, enabled = enabled, shapes = ButtonDefaults.shapes()) {
    Glyph(R.drawable.ic_add, modifier = Modifier.size(ButtonDefaults.IconSize))
    Spacer(Modifier.width(ButtonDefaults.IconSpacing))
    Text("Add files")
  }
}
