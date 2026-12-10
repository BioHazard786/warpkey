import { CopyBlock } from "@/components/copy-block";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
            Paste into <code>~/.ssh/config</code>, save each private key as{" "}
            <code>~/.ssh/&lt;host&gt;</code> (mode 600), then connect with{" "}
            <code>ssh {hosts[0]?.alias ?? "<host>"}</code>.
          </DialogDescription>
        </DialogHeader>
        {hosts.length > 0 ? (
          <CopyBlock label="~/.ssh/config" value={sshConfig(hosts)} />
        ) : null}
        {missing.length > 0 ? (
          <Alert>
            <AlertDescription>
              No host set, so left out: {missing.join(", ")}. Add one as{" "}
              <code>host</code> or <code>host:port</code>.
            </AlertDescription>
          </Alert>
        ) : null}
      </DialogContent>
    </Dialog>
  );
};
