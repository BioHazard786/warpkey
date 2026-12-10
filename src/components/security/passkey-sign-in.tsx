import { IconFingerprint } from "@tabler/icons-react";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

import { LastUsedFrame } from "@/components/last-used";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { notifyError } from "@/lib/errors";

/** The passkey button, plus passkeys offered in the email field's autofill. */
export const PasskeySignIn = ({
  lastUsed,
  next,
}: {
  lastUsed: boolean;
  next: string;
}) => {
  const router = useRouter();

  useEffect(() => {
    const offerInAutofill = async () => {
      const available =
        await globalThis.PublicKeyCredential?.isConditionalMediationAvailable?.();
      if (!available) {
        return;
      }
      // Errors here mean nobody picked one (or the button took over): stay quiet.
      const result = await authClient.signIn.passkey({ autoFill: true });
      if (result.data) {
        await router.navigate({ href: next });
      }
    };
    offerInAutofill();
  }, [next, router]);

  const signIn = async () => {
    const result = await authClient.signIn.passkey();
    if (result.error) {
      notifyError(new Error(result.error.message ?? "Passkey sign-in failed."));
      return;
    }
    await router.navigate({ href: next });
  };

  return (
    <LastUsedFrame active={lastUsed}>
      <Button
        className="w-full"
        onClick={signIn}
        type="button"
        variant="outline"
      >
        <IconFingerprint data-icon="inline-start" />
        Sign in with a passkey
      </Button>
    </LastUsedFrame>
  );
};
