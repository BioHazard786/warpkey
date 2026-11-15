import { IconMoodSad } from "@tabler/icons-react";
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
import { Spinner } from "@/components/ui/spinner";
import { errorMessage } from "@/lib/errors";
import { decryptShare } from "@/lib/share-crypto";
import { consumeShareFn } from "@/server/functions/shares";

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

const SharePage = () => {
  const { id } = Route.useParams();
  const consume = useServerFn(consumeShareFn);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const open = async () => {
    // The key lives only in the fragment, which is never sent to the server.
    const key = window.location.hash.slice(1);
    if (!KEY_PATTERN.test(key)) {
      // Checked before asking the server, so a broken link doesn't use up a view.
      setFailure("This link is incomplete. Ask for a new one.");
      return;
    }
    setBusy(true);
    try {
      const blob = await consume({ data: { id } });
      window.history.replaceState(null, "", window.location.pathname);
      try {
        setText(await decryptShare(blob, key));
      } catch {
        // The view is already used, so say plainly why nothing opened.
        setFailure(
          "The key in this link is wrong or damaged. Ask for a new link."
        );
      }
    } catch (error) {
      setFailure(errorMessage(error));
    }
    setBusy(false);
  };

  if (failure) {
    return (
      <AuthShell title="Shared secret">
        <Unavailable message={failure} />
      </AuthShell>
    );
  }

  if (text !== null) {
    return (
      <AuthShell
        description="Copy what you need now. It can't be shown again."
        title="Shared secret"
      >
        <CopyBlock label="Shared secret" value={text} />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      description="Someone shared a login with you. Opening it uses one of its limited views."
      title="Shared secret"
    >
      <Button className="w-full" disabled={busy} onClick={open}>
        {busy ? <Spinner data-icon="inline-start" /> : null}
        Reveal secret
      </Button>
    </AuthShell>
  );
};

export const Route = createFileRoute("/s/$id")({
  component: SharePage,
  head: () => ({ meta: [{ content: "noindex", name: "robots" }] }),
});
