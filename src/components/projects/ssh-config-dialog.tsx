import { IconInfoCircle } from "@tabler/icons-react";

import { CopyBlock } from "@/components/copy-block";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { sshConfig, sshHosts } from "@/lib/ssh-config";
import type { SshTarget } from "@/lib/ssh-config";

/** From list metadata only: nothing is revealed to build it. */
export const SshConfigDialog = ({
  credentials,
  onOpenChange,
}: {
  credentials: SshTarget[];
  onOpenChange: (open: boolean) => void;
}) => {
  const { hosts, missing } = sshHosts(credentials);
  return (
    <Dialog onOpenChange={onOpenChange} open>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>SSH config</DialogTitle>
          <DialogDescription>
            Paste into <code>~/.ssh/config</code> and save each key as{" "}
            <code>~/.ssh/&lt;host&gt;</code>.
          </DialogDescription>
        </DialogHeader>
        {hosts.length > 0 ? (
          <CopyBlock label="~/.ssh/config" value={sshConfig(hosts)} />
        ) : null}
        {missing.length > 0 ? (
          <Alert variant="info">
            <IconInfoCircle />
            <AlertTitle>Left out, no host set</AlertTitle>
            <AlertDescription>{missing.join(", ")}</AlertDescription>
          </Alert>
        ) : null}
      </DialogContent>
    </Dialog>
  );
};
