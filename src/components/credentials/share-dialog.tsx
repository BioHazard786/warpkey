import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { CopyBlock } from "@/components/copy-block";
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
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { notifyError } from "@/lib/errors";
import {
  encryptShare,
  generatePin,
  MAX_SHARE_CIPHERTEXT,
  pinProblem,
} from "@/lib/share-crypto";
import { formatShareText } from "@/lib/share-text";
import { createShareFn } from "@/server/functions/shares";
import { revealCredentialFn } from "@/server/functions/vault";

import type { CredentialMeta } from "./types";

const HOUR_MS = 3_600_000;
const TOO_LARGE_MESSAGE =
  "This credential is too large to share. Remove some fields or notes, or share it another way.";
const VIEW_ITEMS = [
  { label: "1 view (burns after reading)", value: "1" },
  { label: "3 views", value: "3" },
  { label: "10 views", value: "10" },
];
const EXPIRY_ITEMS = [
  { label: "1 hour", value: String(HOUR_MS) },
  { label: "24 hours", value: String(24 * HOUR_MS) },
  { label: "7 days", value: String(7 * 24 * HOUR_MS) },
];

export const Choice = ({
  items,
  label,
  onChange,
  value,
}: {
  items: { label: string; value: string }[];
  label: string;
  onChange: (value: string) => void;
  value: string;
}) => (
  <Field>
    <FieldLabel>{label}</FieldLabel>
    <Select items={items} onValueChange={(v) => v && onChange(v)} value={value}>
      <SelectTrigger className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        <SelectGroup>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  </Field>
);

/** Null means no PIN. A PIN goes to the recipient another way, such as a call. */
export const PinField = ({
  onChange,
  pin,
}: {
  onChange: (pin: string | null) => void;
  pin: string | null;
}) => (
  <Field>
    <div className="flex items-center justify-between gap-3">
      <FieldLabel htmlFor="share-pin-switch">Require a PIN</FieldLabel>
      <Switch
        checked={pin !== null}
        id="share-pin-switch"
        onCheckedChange={(on) => onChange(on ? generatePin() : null)}
      />
    </div>
    {pin === null ? (
      <FieldDescription>
        Anyone with the link can open it. Add a PIN for anything sensitive.
      </FieldDescription>
    ) : (
      <>
        <Input
          aria-label="PIN"
          autoComplete="off"
          maxLength={32}
          onChange={(e) => onChange(e.target.value)}
          value={pin}
        />
        <FieldDescription>
          Tell them the PIN by phone or in person, not next to the link. Five
          wrong tries delete the link.
        </FieldDescription>
      </>
    )}
  </Field>
);

interface Props {
  credential: CredentialMeta;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}

/** Mounted only while open (see the caller), so the link never outlives the dialog. */
const ShareForm = ({ credential, onOpenChange }: Omit<Props, "open">) => {
  const reveal = useServerFn(revealCredentialFn);
  const create = useServerFn(createShareFn);
  const [views, setViews] = useState("1");
  const [expiry, setExpiry] = useState(String(24 * HOUR_MS));
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [pin, setPin] = useState<string | null>(null);

  const share = async () => {
    const problem = pinProblem(pin);
    if (problem) {
      notifyError(new Error(problem));
      return;
    }
    // Revealing is audited, then the browser encrypts; the server never sees the key.
    const secret = await reveal({ data: { credentialId: credential.id } });
    const { key, ...blob } = await encryptShare(
      formatShareText(credential, secret),
      pin ?? undefined
    );
    if (blob.ciphertext.length > MAX_SHARE_CIPHERTEXT) {
      notifyError(new Error(TOO_LARGE_MESSAGE));
      return;
    }
    const { id } = await create({
      data: {
        ...blob,
        credentialId: credential.id,
        maxViews: Number(views),
        ttlMs: Number(expiry),
      },
    });
    setLink(`${window.location.origin}/s/${id}#${key}`);
  };

  const submit = async () => {
    setBusy(true);
    // `finally` isn't supported by React Compiler; the catch swallows, so the reset always runs.
    await share().catch(notifyError);
    // oxlint-disable-next-line react-doctor/no-loading-flag-reset-outside-finally
    setBusy(false);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Share {credential.title}</DialogTitle>
        <DialogDescription>
          Creates a link you can send to someone outside the team. The secret is
          encrypted in your browser and the key stays in the link, so Warpkey
          can&apos;t read it.
        </DialogDescription>
      </DialogHeader>
      {link ? (
        <div className="flex min-w-0 flex-col gap-3">
          <CopyBlock label="Share link" value={link} />
          {pin ? <CopyBlock label="PIN (send separately)" value={pin} /> : null}
          <Alert>
            <AlertDescription>
              Copy it now. The key isn&apos;t stored anywhere, so this link
              can&apos;t be shown again. Attachments and 2FA seeds aren&apos;t
              included.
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
          <PinField
            onChange={(next) => {
              setPin(next);
              // A PIN-protected link is for one person: burn it once read.
              if (next !== null && pin === null) {
                setViews("1");
              }
            }}
            pin={pin}
          />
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

export const ShareDialog = ({ credential, onOpenChange, open }: Props) => (
  <Dialog onOpenChange={onOpenChange} open={open}>
    <DialogContent>
      {open ? (
        <ShareForm credential={credential} onOpenChange={onOpenChange} />
      ) : null}
    </DialogContent>
  </Dialog>
);
