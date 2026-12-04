import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";

import { Progress } from "@/components/ui/progress";
import { notifyError } from "@/lib/errors";
import { totpFn } from "@/server/functions/vault";

import { SecretRow } from "./secret-row";

const PERIOD_SECONDS = 30;

/** Fetches the current code from the server; the TOTP secret never reaches the browser. */
export const TotpCode = ({ credentialId }: { credentialId: string }) => {
  const fetchCode = useServerFn(totpFn);
  const [state, setState] = useState<{
    code: string;
    expiresAt: number;
  } | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Fetch a code, then schedule the next fetch for when it expires.
  // oxlint-disable-next-line react-doctor/effect-needs-cleanup -- the cleanup clears the latest timer
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      try {
        const { code, remaining } = await fetchCode({ data: { credentialId } });
        if (cancelled) {
          return;
        }
        setState({ code, expiresAt: Date.now() + remaining * 1000 });
        timer = setTimeout(refresh, remaining * 1000);
      } catch (error) {
        notifyError(error);
      }
    };
    refresh();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [credentialId, fetchCode]);

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(interval);
  }, []);

  if (!state) {
    return null;
  }
  const remaining = Math.max(0, Math.ceil((state.expiresAt - now) / 1000));
  return (
    <div className="flex flex-col gap-2">
      <SecretRow label="One-time code" masked={false} value={state.code} />
      <Progress value={(remaining / PERIOD_SECONDS) * 100} />
    </div>
  );
};
