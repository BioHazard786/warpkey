import { IconTrash } from "@tabler/icons-react";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";

import { CopyBlock } from "@/components/copy-block";
import { Choice } from "@/components/credentials/share-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { Input } from "@/components/ui/input";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { When } from "@/components/when";
import { TYPE_ITEMS, TYPE_META } from "@/lib/credential-labels";
import type { CredentialType } from "@/lib/credential-types";
import { notifyError, notifySuccess } from "@/lib/errors";
import {
  createSecretRequestFn,
  listSecretRequestsFn,
  revokeSecretRequestFn,
} from "@/server/functions/requests";

const HOUR_MS = 3_600_000;
const EXPIRY_ITEMS = [
  { label: "1 hour", value: String(HOUR_MS) },
  { label: "24 hours", value: String(24 * HOUR_MS) },
  { label: "7 days", value: String(7 * 24 * HOUR_MS) },
];

type Pending = Awaited<ReturnType<typeof listSecretRequestsFn>>;

const PendingList = ({
  pending,
  onRevoke,
}: {
  onRevoke: (id: string) => void;
  pending: Pending;
}) =>
  pending.length > 0 ? (
    <div className="flex flex-col gap-2">
      <p className="text-muted-foreground text-xs">Waiting for an answer</p>
      <ItemGroup>
        {pending.map((r) => (
          <Item key={r.id} size="sm" variant="outline">
            <ItemContent>
              <ItemTitle>
                {r.title || (r.type ? TYPE_META[r.type].label : "Any secret")}
              </ItemTitle>
              <ItemDescription>
                {r.requestedBy} · expires <When value={r.expiresAt} />
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <Button
                aria-label="Cancel this request"
                onClick={() => onRevoke(r.id)}
                size="icon-sm"
                variant="ghost"
              >
                <IconTrash />
              </Button>
            </ItemActions>
          </Item>
        ))}
      </ItemGroup>
    </div>
  ) : null;

const RequestForm = ({
  onOpenChange,
  projectId,
}: {
  onOpenChange: (open: boolean) => void;
  projectId: string;
}) => {
  const create = useServerFn(createSecretRequestFn);
  const list = useServerFn(listSecretRequestsFn);
  const revoke = useServerFn(revokeSecretRequestFn);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<CredentialType>("login");
  const [note, setNote] = useState("");
  const [expiry, setExpiry] = useState(String(7 * 24 * HOUR_MS));
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>([]);

  useEffect(() => {
    list({ data: { projectId } }).then(setPending).catch(notifyError);
  }, [list, projectId]);

  const submit = async () => {
    setBusy(true);
    try {
      const { url } = await create({
        data: {
          note: note || undefined,
          projectId,
          title: title || undefined,
          ttlMs: Number(expiry),
          type,
        },
      });
      setLink(url);
    } catch (error) {
      notifyError(error);
    }
    setBusy(false);
  };

  const cancel = async (id: string) => {
    try {
      await revoke({ data: { id } });
      setPending((p) => p.filter((r) => r.id !== id));
      notifySuccess("Request cancelled");
    } catch (error) {
      notifyError(error);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Request a secret</DialogTitle>
        <DialogDescription>
          Send the link to your client. They fill in the login and it lands
          here, encrypted, with no chat history holding a password. Each link
          works once.
        </DialogDescription>
      </DialogHeader>
      {link ? (
        <div className="flex min-w-0 flex-col gap-3">
          <CopyBlock label="Request link" value={link} />
          <Alert>
            <AlertDescription>
              Copy it now; it can&apos;t be shown again. You&apos;ll see the
              answer in this project&apos;s credentials and activity.
            </AlertDescription>
          </Alert>
        </div>
      ) : (
        <FieldGroup>
          <Choice
            items={TYPE_ITEMS}
            label="What kind"
            onChange={(v) => setType(v as CredentialType)}
            value={type}
          />
          <Field>
            <FieldLabel htmlFor="request-title">Title (optional)</FieldLabel>
            <Input
              id="request-title"
              maxLength={120}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Hosting control panel"
              value={title}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="request-note">
              Message to the client (optional)
            </FieldLabel>
            <Textarea
              id="request-note"
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Shown on the page they open"
              value={note}
            />
          </Field>
          <Choice
            items={EXPIRY_ITEMS}
            label="Expires after"
            onChange={setExpiry}
            value={expiry}
          />
          <PendingList onRevoke={cancel} pending={pending} />
        </FieldGroup>
      )}
      <DialogFooter>
        <Button onClick={() => onOpenChange(false)} variant="outline">
          {link ? "Done" : "Cancel"}
        </Button>
        {link ? null : (
          <Button disabled={busy} onClick={submit}>
            {busy ? <Spinner data-icon="inline-start" /> : null}
            Create link
          </Button>
        )}
      </DialogFooter>
    </>
  );
};

/** Mounted by the caller only while open, so each opening starts fresh. */
export const RequestDialog = ({
  onOpenChange,
  projectId,
}: {
  onOpenChange: (open: boolean) => void;
  projectId: string;
}) => (
  <Dialog onOpenChange={onOpenChange} open>
    <DialogContent>
      <RequestForm onOpenChange={onOpenChange} projectId={projectId} />
    </DialogContent>
  </Dialog>
);
