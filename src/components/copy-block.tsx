import { IconCopy } from "@tabler/icons-react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { copyWithAutoClear } from "@/lib/clipboard";
import { notifyError, notifySuccess } from "@/lib/errors";

/** A read-only, copyable multi-line value (keys, .env, notes, one-time links). */
export const CopyBlock = ({
  label,
  value,
}: {
  label: string;
  value: string;
}) => {
  const copy = async () => {
    try {
      await copyWithAutoClear(value);
      notifySuccess("Copied", "The clipboard clears in 30 seconds.");
    } catch (error) {
      notifyError(error);
    }
  };
  return (
    <InputGroup className="min-w-0">
      <InputGroupTextarea
        aria-label={label}
        className="max-h-64 font-mono"
        readOnly
        value={value}
      />
      <InputGroupAddon align="block-start" className="border-b">
        <InputGroupText>{label}</InputGroupText>
        <InputGroupButton
          aria-label={`Copy ${label}`}
          className="ml-auto"
          onClick={copy}
          size="icon-xs"
        >
          <IconCopy />
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
};
