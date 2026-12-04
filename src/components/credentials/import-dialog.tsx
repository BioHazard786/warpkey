import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { IMPORT_BATCH } from "@/lib/credential-types";
import { parseCsv } from "@/lib/csv";
import { errorMessage, notifyError, notifySuccess } from "@/lib/errors";
import { mapImport } from "@/lib/import-map";
import { importCredentialsFn } from "@/server/functions/vault";

type Parsed = ReturnType<typeof mapImport>;

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const SHOWN_SKIPS = 5;

const readExport = async (file: File): Promise<Parsed> => {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("That file is larger than 5MB.");
  }
  return mapImport(parseCsv(await file.text()));
};

const Preview = ({ parsed }: { parsed: Parsed }) => (
  <div className="text-muted-foreground flex flex-col gap-1 text-sm">
    <p className="text-foreground">
      {parsed.inputs.length} ready to import
      {parsed.skipped.length > 0 ? `, ${parsed.skipped.length} skipped` : ""}
    </p>
    {parsed.skipped.slice(0, SHOWN_SKIPS).map((s) => (
      <p className="break-words" key={s.row}>
        Row {s.row}: {s.reason}
      </p>
    ))}
    {parsed.skipped.length > SHOWN_SKIPS ? <p>…and more.</p> : null}
  </div>
);

/** Reads a CSV export in the browser and creates its rows in this project. */
export const ImportDialog = ({
  onImported,
  onOpenChange,
  projectId,
}: {
  onImported: () => Promise<unknown>;
  onOpenChange: (open: boolean) => void;
  projectId: string;
}) => {
  const importBatch = useServerFn(importCredentialsFn);
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const busy = done !== null;

  const pick = async (file: File | undefined) => {
    setParsed(null);
    if (!file) {
      return;
    }
    try {
      setParsed(await readExport(file));
    } catch (error) {
      notifyError(error);
    }
  };

  const run = async ({ inputs, skipped }: Parsed) => {
    let sent = 0;
    // One batch after another: each is saved before the next is sent.
    const sendFrom = async (): Promise<void> => {
      const batch = inputs.slice(sent, sent + IMPORT_BATCH);
      if (batch.length === 0) {
        return;
      }
      await importBatch({ data: { inputs: batch, projectId } });
      sent += batch.length;
      setDone(sent);
      await sendFrom();
    };
    setDone(0);
    try {
      await sendFrom();
      notifySuccess(`Imported ${sent} credentials`);
      onOpenChange(false);
    } catch (error) {
      notifyError(
        new Error(
          `Imported ${sent} of ${inputs.length}. ${errorMessage(error)}`
        )
      );
      // Keep only what's left, so retrying doesn't create duplicates.
      setParsed({ inputs: inputs.slice(sent), skipped });
    }
    setDone(null);
    await onImported();
  };

  return (
    <Dialog onOpenChange={(open) => !busy && onOpenChange(open)} open>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Import credentials</DialogTitle>
          <DialogDescription>
            A CSV export from Bitwarden, 1Password or a browser. Delete the file
            afterwards: it holds these passwords in plain text.
          </DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="import-file">CSV file</FieldLabel>
            <Input
              accept=".csv,text/csv"
              disabled={busy}
              id="import-file"
              onChange={(e) => pick(e.target.files?.[0])}
              type="file"
            />
          </Field>
          {parsed ? <Preview parsed={parsed} /> : null}
          {parsed && busy ? (
            <Progress
              aria-label="Import progress"
              max={parsed.inputs.length}
              value={done}
            />
          ) : null}
          <Button
            disabled={busy || !parsed?.inputs.length}
            onClick={() => parsed && run(parsed)}
            type="button"
          >
            {busy ? <Spinner data-icon="inline-start" /> : null}
            Import
          </Button>
        </FieldGroup>
      </DialogContent>
    </Dialog>
  );
};
