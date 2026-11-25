import { CopyButton } from "@/components/copy-button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupText,
  InputGroupTextarea,
} from "@/components/ui/input-group";

/** A read-only, copyable multi-line value (keys, .env, notes, one-time links). */
export const CopyBlock = ({
  label,
  value,
}: {
  label: string;
  value: string;
}) => (
  <InputGroup className="min-w-0">
    <InputGroupTextarea
      aria-label={label}
      className="max-h-64 font-mono"
      readOnly
      value={value}
    />
    <InputGroupAddon align="block-start" className="border-b">
      <InputGroupText>{label}</InputGroupText>
      <CopyButton className="ml-auto" label={`Copy ${label}`} value={value} />
    </InputGroupAddon>
  </InputGroup>
);
