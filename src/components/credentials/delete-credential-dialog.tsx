import { useServerFn } from "@tanstack/react-start";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { notifyError, notifySuccess } from "@/lib/errors";
import { deleteCredentialFn } from "@/server/functions/vault";

import type { CredentialMeta } from "./types";

interface Props {
  credential: CredentialMeta | null;
  onDeleted: () => void;
  onOpenChange: (open: boolean) => void;
}

export const DeleteCredentialDialog = ({
  credential,
  onDeleted,
  onOpenChange,
}: Props) => {
  const remove = useServerFn(deleteCredentialFn);

  const doDelete = async () => {
    if (!credential) {
      return;
    }
    try {
      await remove({ data: { credentialId: credential.id } });
      notifySuccess("Credential deleted");
      onOpenChange(false);
      onDeleted();
    } catch (error) {
      notifyError(error);
    }
  };

  return (
    <AlertDialog onOpenChange={onOpenChange} open={credential !== null}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {credential?.title}?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently removes the credential and its history. It
            can&apos;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={doDelete} variant="destructive">
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
