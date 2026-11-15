import {
  IconDotsVertical,
  IconPencil,
  IconShare,
  IconTrash,
} from "@tabler/icons-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { atLeast } from "@/lib/permissions";

import type { CredentialMeta } from "./types";

interface Props {
  credential: CredentialMeta;
  onDelete: (credential: CredentialMeta) => void;
  onEdit: (credential: CredentialMeta) => void;
  onShare: (credential: CredentialMeta) => void;
}

export const CredentialActions = ({
  credential,
  onDelete,
  onEdit,
  onShare,
}: Props) => {
  const canEdit = atLeast(credential.permission, "editor");
  const canDelete = credential.permission === "manager";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            aria-label={`Actions for ${credential.title}`}
            size="icon-sm"
            variant="ghost"
          />
        }
      >
        <IconDotsVertical />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => onShare(credential)}>
          <IconShare />
          Share link
        </DropdownMenuItem>
        {canEdit ? (
          <DropdownMenuItem onClick={() => onEdit(credential)}>
            <IconPencil />
            Edit
          </DropdownMenuItem>
        ) : null}
        {canDelete ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => onDelete(credential)}
              variant="destructive"
            >
              <IconTrash />
              Delete
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
