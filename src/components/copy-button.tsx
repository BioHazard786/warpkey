import { IconCheck, IconCopy } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";

import { InputGroupButton } from "@/components/ui/input-group";
import { copyWithAutoClear } from "@/lib/clipboard";
import { notifyError } from "@/lib/errors";

const TICK_MS = 2000;

/** Copy icon that turns into a tick for a moment once the value is on the clipboard. */
export const CopyButton = ({
  className,
  label,
  value,
}: {
  className?: string;
  label: string;
  value: string;
}) => {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await copyWithAutoClear(value);
    } catch (error) {
      notifyError(error);
      return;
    }
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), TICK_MS);
  };

  return (
    <InputGroupButton
      aria-label={copied ? "Copied" : label}
      className={className}
      onClick={copy}
      size="icon-xs"
      title={copied ? "Copied (clears in 30s)" : label}
    >
      {copied ? <IconCheck /> : <IconCopy />}
    </InputGroupButton>
  );
};
