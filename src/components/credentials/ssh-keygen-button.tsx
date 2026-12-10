import { IconKey } from "@tabler/icons-react";
import { useState } from "react";

import { CopyBlock } from "@/components/copy-block";
import { Button } from "@/components/ui/button";
import { notifyError } from "@/lib/errors";
import { canGenerateSshKey, generateSshKey } from "@/lib/ssh-keygen";
import type { SshKeyPair } from "@/lib/ssh-keygen";

const UNSUPPORTED =
  "This browser can't make Ed25519 keys. Run `ssh-keygen -t ed25519` and paste the private key here instead.";

/** Makes a fresh deploy key in the browser; the private half never leaves it unencrypted except to the vault. */
export const SshKeygenButton = ({
  comment,
  onKey,
  publicKey,
}: {
  comment: string;
  onKey: (pair: SshKeyPair) => void;
  publicKey: string | null;
}) => {
  const [busy, setBusy] = useState(false);

  const generate = async () => {
    if (!(await canGenerateSshKey())) {
      throw new Error(UNSUPPORTED);
    }
    onKey(await generateSshKey(comment));
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await generate().catch(notifyError);
          // oxlint-disable-next-line react-doctor/no-loading-flag-reset-outside-finally
          setBusy(false);
        }}
        type="button"
        variant="outline"
      >
        <IconKey data-icon="inline-start" />
        {publicKey ? "Generate another key" : "Generate Ed25519 key"}
      </Button>
      {publicKey ? (
        <CopyBlock
          label="Public key (add to authorized_keys or the deploy-key page)"
          value={publicKey}
        />
      ) : null}
    </div>
  );
};
