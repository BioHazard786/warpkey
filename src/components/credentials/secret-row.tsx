import { IconCopy, IconEye, IconEyeOff } from "@tabler/icons-react";
import { useState } from "react";

import { Field, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { copyWithAutoClear } from "@/lib/clipboard";
import { notifyError, notifySuccess } from "@/lib/errors";

interface Props {
  label: string;
  /** Hide behind a reveal toggle (default). Plain values are always visible. */
  masked?: boolean;
  value: string;
}

export const SecretRow = ({ label, masked = true, value }: Props) => {
  const [shown, setShown] = useState(false);
  const copy = async () => {
    try {
      await copyWithAutoClear(value);
      notifySuccess("Copied", "The clipboard clears in 30 seconds.");
    } catch (error) {
      notifyError(error);
    }
  };
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <InputGroup>
        <InputGroupInput
          readOnly
          type={masked && !shown ? "password" : "text"}
          value={value}
        />
        <InputGroupAddon align="inline-end">
          {masked ? (
            <InputGroupButton
              aria-label={shown ? "Hide" : "Show"}
              onClick={() => setShown((s) => !s)}
              size="icon-xs"
            >
              {shown ? <IconEyeOff /> : <IconEye />}
            </InputGroupButton>
          ) : null}
          <InputGroupButton aria-label="Copy" onClick={copy} size="icon-xs">
            <IconCopy />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </Field>
  );
};
