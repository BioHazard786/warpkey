import { IconEye, IconEyeOff } from "@tabler/icons-react";
import { useState } from "react";

import { CopyButton } from "@/components/copy-button";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";

interface Props {
  label: string;
  /** Hide behind a reveal toggle (default). Plain values are always visible. */
  masked?: boolean;
  value: string;
}

export const SecretRow = ({ label, masked = true, value }: Props) => {
  const [shown, setShown] = useState(false);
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
          <CopyButton label="Copy" value={value} />
        </InputGroupAddon>
      </InputGroup>
    </Field>
  );
};
