import { IconAlertTriangle } from "@tabler/icons-react";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { CopyBlock } from "@/components/copy-block";
import { Choice, PinField } from "@/components/credentials/share-dialog";
import type { CredentialMeta } from "@/components/credentials/types";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { notifyError } from "@/lib/errors";
import {
  encryptShare,
  generatePin,
  MAX_BUNDLE_CIPHERTEXT,
  pinProblem,
} from "@/lib/share-crypto";
import type { ShareBundle } from "@/lib/share-text";
import { createProjectShareFn } from "@/server/functions/shares";
import { archiveProjectFn, revealCredentialFn } from "@/server/functions/vault";

const HOUR_MS = 3_600_000;
const EXPIRY_ITEMS = [
  { label: "24 hours", value: String(24 * HOUR_MS) },
  { label: "7 days", value: String(7 * 24 * HOUR_MS) },
];
const VIEW_ITEMS = [
  { label: "1 view (burns after reading)", value: "1" },
  { label: "3 views", value: "3" },
];

interface Props {
  credentials: CredentialMeta[];
  onDone: () => void;
  onOpenChange: (open: boolean) => void;
  project: { archivedAt: Date | null; id: string; name: string };
}

const HandoverForm = ({
  credentials,
  onDone,
  onOpenChange,
  project,
}: Props) => {
  const reveal = useServerFn(revealCredentialFn);
  const create = useServerFn(createProjectShareFn);
  const archive = useServerFn(archiveProjectFn);
  const [pin, setPin] = useState<string | null>(generatePin);
  const [views, setViews] = useState("1");
  const [expiry, setExpiry] = useState(String(7 * 24 * HOUR_MS));
  const [archiveAfter, setArchiveAfter] = useState(!project.archivedAt);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);

  const handOver = async () => {
    const problem = pinProblem(pin);
    if (problem) {
      throw new Error(problem);
    }
    // Each reveal is audited, as if they were opened one by one.
    const secrets = await Promise.all(
      credentials.map((c) => reveal({ data: { credentialId: c.id } }))
    );
    const bundle: ShareBundle = {
      // Files and 2FA seeds stay behind, as with single shares.
      items: credentials.map((c, i) => ({
        secret: {
          ...secrets[i],
          attachments: undefined,
          totpSecret: undefined,
        },
        title: c.title,
        url: c.url,
        username: c.username,
      })),
      project: project.name,
      version: 1,
    };
    const { key, ...blob } = await encryptShare(
      JSON.stringify(bundle),
      pin ?? undefined
    );
    if (blob.ciphertext.length > MAX_BUNDLE_CIPHERTEXT) {
      throw new Error(
        "This project is too large to hand over in one link. Share its biggest credentials separately."
      );
    }
    const { id } = await create({
      data: {
        ...blob,
        maxViews: Number(views),
        projectId: project.id,
        ttlMs: Number(expiry),
      },
    });
    setLink(`${window.location.origin}/s/${id}#${key}`);
    if (archiveAfter) {
      await archive({ data: { archived: true, projectId: project.id } });
    }
    onDone();
  };

  const submit = async () => {
    setBusy(true);
    await handOver().catch(notifyError);
    // oxlint-disable-next-line react-doctor/no-loading-flag-reset-outside-finally
    setBusy(false);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Hand over {project.name}</DialogTitle>
        <DialogDescription>
          All {credentials.length} credentials in one encrypted link for the
          client. Files and 2FA seeds stay behind.
        </DialogDescription>
      </DialogHeader>
      {link ? (
        <div className="flex min-w-0 flex-col gap-3">
          <CopyBlock label="Handover link" value={link} />
          {pin ? <CopyBlock label="PIN (send separately)" value={pin} /> : null}
          <Alert variant="warning">
            <IconAlertTriangle />
            <AlertTitle>Copy it now</AlertTitle>
            <AlertDescription>
              It can&apos;t be shown again. The client can download a CSV from
              it.
            </AlertDescription>
          </Alert>
        </div>
      ) : (
        <FieldGroup>
          <Choice
            items={VIEW_ITEMS}
            label="Allowed views"
            onChange={setViews}
            value={views}
          />
          <Choice
            items={EXPIRY_ITEMS}
            label="Expires after"
            onChange={setExpiry}
            value={expiry}
          />
          <PinField onChange={setPin} pin={pin} />
          {project.archivedAt ? null : (
            <Field>
              <div className="flex items-center justify-between gap-3">
                <FieldLabel htmlFor="handover-archive">
                  Archive the project afterwards
                </FieldLabel>
                <Switch
                  checked={archiveAfter}
                  id="handover-archive"
                  onCheckedChange={setArchiveAfter}
                />
              </div>
            </Field>
          )}
        </FieldGroup>
      )}
      <DialogFooter>
        <Button onClick={() => onOpenChange(false)} variant="outline">
          {link ? "Done" : "Cancel"}
        </Button>
        {link ? null : (
          <Button disabled={busy || credentials.length === 0} onClick={submit}>
            {busy ? <Spinner data-icon="inline-start" /> : null}
            Create handover link
          </Button>
        )}
      </DialogFooter>
    </>
  );
};

/** Mounted by the caller only while open, so the link never outlives it. */
export const HandoverDialog = (props: Props) => (
  <Dialog onOpenChange={props.onOpenChange} open>
    <DialogContent>
      <HandoverForm {...props} />
    </DialogContent>
  </Dialog>
);
