import { IconDownload, IconMoodSad } from "@tabler/icons-react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { AuthShell } from "@/components/auth-shell";
import { CopyBlock } from "@/components/copy-block";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toCsv } from "@/lib/csv";
import { errorMessage } from "@/lib/errors";
import { downloadText } from "@/lib/files";
import { decryptShare, pinProofFor } from "@/lib/share-crypto";
import { bundleRows, formatShareText, isShareBundle } from "@/lib/share-text";
import type { ShareBundle } from "@/lib/share-text";
import { consumeShareFn, shareInfoFn } from "@/server/functions/shares";

const KEY_PATTERN = /^[A-Za-z0-9_-]{43}$/u;

const Unavailable = ({ message }: { message: string }) => (
  <Empty>
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <IconMoodSad />
      </EmptyMedia>
      <EmptyTitle>Can&apos;t open this link</EmptyTitle>
      <EmptyDescription>{message}</EmptyDescription>
    </EmptyHeader>
  </Empty>
);

const Bundle = ({ bundle }: { bundle: ShareBundle }) => (
  <div className="flex flex-col gap-3">
    <Button
      onClick={() =>
        downloadText(
          `${bundle.project}.csv`,
          "text/csv",
          toCsv(bundleRows(bundle))
        )
      }
      variant="outline"
    >
      <IconDownload data-icon="inline-start" />
      Download all as CSV
    </Button>
    {bundle.items.map((item, i) => (
      <CopyBlock
        // oxlint-disable-next-line react-doctor/no-array-index-as-key -- a fixed list; titles can repeat
        key={`${item.title}-${i}`}
        label={item.title}
        value={formatShareText(item, item.secret)}
      />
    ))}
  </div>
);

type Opened =
  | { kind: "text"; text: string }
  | { bundle: ShareBundle; kind: "bundle" };

const read = (plaintext: string): Opened => {
  try {
    const parsed: unknown = JSON.parse(plaintext);
    if (isShareBundle(parsed)) {
      return { bundle: parsed, kind: "bundle" };
    }
  } catch {
    // Plain text: a single shared credential.
  }
  return { kind: "text", text: plaintext };
};

const SharePage = () => {
  const { id } = Route.useParams();
  const consume = useServerFn(consumeShareFn);
  const info = useServerFn(shareInfoFn);
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  // Set once the server says this link wants a PIN.
  const [pinSalt, setPinSalt] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);

  const open = async (key: string) => {
    const known = pinSalt ? null : await info({ data: { id } });
    const salt = pinSalt ?? known?.pinSalt ?? null;
    if (salt && !pinSalt) {
      // Ask first: opening without the PIN would only count as a wrong guess.
      setPinSalt(salt);
      return;
    }
    const lock = salt ? { pin, pinSalt: salt } : undefined;
    const pinProof = lock
      ? await pinProofFor(key, pin, lock.pinSalt)
      : undefined;
    let blob: Awaited<ReturnType<typeof consume>>;
    try {
      blob = await consume({ data: { id, pinProof } });
    } catch (error) {
      // Still alive means the PIN was wrong and there are tries left.
      const alive = salt && (await info({ data: { id } }).catch(() => null));
      if (!alive) {
        throw error;
      }
      setPinError(errorMessage(error));
      return;
    }
    window.history.replaceState(null, "", window.location.pathname);
    try {
      setOpened(read(await decryptShare(blob, key, lock)));
    } catch {
      // The view is already used, so say plainly why nothing opened.
      setFailure(
        "The key in this link is wrong or damaged. Ask for a new link."
      );
    }
  };

  const submit = async () => {
    // The key lives only in the fragment, which is never sent to the server.
    const key = window.location.hash.slice(1);
    if (!KEY_PATTERN.test(key)) {
      // Checked before asking the server, so a broken link doesn't use up a view.
      setFailure("This link is incomplete. Ask for a new one.");
      return;
    }
    setBusy(true);
    setPinError(null);
    await open(key).catch((error: unknown) => setFailure(errorMessage(error)));
    // oxlint-disable-next-line react-doctor/no-loading-flag-reset-outside-finally
    setBusy(false);
  };

  if (failure) {
    return (
      <AuthShell title="Shared secret">
        <Unavailable message={failure} />
      </AuthShell>
    );
  }

  if (opened?.kind === "bundle") {
    return (
      <AuthShell
        description="Everything handed over to you. Save it now: this page can't be shown again."
        title={opened.bundle.project}
      >
        <Bundle bundle={opened.bundle} />
      </AuthShell>
    );
  }

  if (opened) {
    return (
      <AuthShell
        description="Copy what you need now. It can't be shown again."
        title="Shared secret"
      >
        <CopyBlock label="Shared secret" value={opened.text} />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      description={
        pinSalt
          ? "This link is protected by a PIN. The sender should have given it to you separately."
          : "Someone shared a login with you. Opening it uses one of its limited views."
      }
      title="Shared secret"
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {pinSalt ? (
          <Field data-invalid={Boolean(pinError)}>
            <FieldLabel htmlFor="share-pin">PIN</FieldLabel>
            <Input
              aria-invalid={Boolean(pinError)}
              autoComplete="off"
              autoFocus
              id="share-pin"
              inputMode="numeric"
              onChange={(e) => setPin(e.target.value)}
              value={pin}
            />
            {pinError ? <FieldError>{pinError}</FieldError> : null}
          </Field>
        ) : null}
        <Button
          className="w-full"
          disabled={busy || (pinSalt !== null && pin.length === 0)}
          type="submit"
        >
          {busy ? <Spinner data-icon="inline-start" /> : null}
          {pinSalt ? "Unlock" : "Reveal secret"}
        </Button>
      </form>
    </AuthShell>
  );
};

export const Route = createFileRoute("/s/$id")({
  component: SharePage,
  head: () => ({ meta: [{ content: "noindex", name: "robots" }] }),
});
