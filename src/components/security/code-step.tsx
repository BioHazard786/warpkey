import { IconDeviceMobile, IconKey } from "@tabler/icons-react";
import { Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import type { FormEvent } from "react";

import { AuthShell } from "@/components/auth-shell";
import { OtpField } from "@/components/security/otp-field";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "@/lib/auth-client";
import { notifyError } from "@/lib/errors";

const FORM = "two-factor-code";

/** The second sign-in step for accounts with two-factor on. */
export const CodeStep = ({ next }: { next: string }) => {
  const router = useRouter();
  const [backup, setBackup] = useState(false);
  const [busy, setBusy] = useState(false);
  // Bumped after a wrong code so the field starts empty again.
  const [attempts, setAttempts] = useState(0);

  const verify = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code")).trim();
    setBusy(true);
    try {
      const { error } = await (backup
        ? authClient.twoFactor.verifyBackupCode({ code })
        : authClient.twoFactor.verifyTotp({ code }));
      setBusy(false);
      if (error) {
        notifyError(new Error(error.message ?? "Invalid code."));
        setAttempts((n) => n + 1);
        return;
      }
    } catch (error) {
      setBusy(false);
      notifyError(error);
      return;
    }
    await router.navigate({ href: next });
  };

  return (
    <AuthShell
      description="Your password was accepted. One more step to open the vault."
      footer={
        <Field>
          <Button className="w-full" disabled={busy} form={FORM} type="submit">
            {busy ? <Spinner data-icon="inline-start" /> : null}
            Verify
          </Button>
          <p className="text-muted-foreground text-center text-sm">
            Wrong account?{" "}
            <Link
              className="hover:text-primary underline underline-offset-4 transition-colors"
              search={{}}
              to="/login"
            >
              Back to sign in
            </Link>
          </p>
        </Field>
      }
      title="Verify your sign-in"
    >
      <form id={FORM} onSubmit={verify}>
        <Field>
          <div className="flex items-center justify-between gap-2">
            <FieldLabel htmlFor="code">
              {backup ? "Backup code" : "Verification code"}
            </FieldLabel>
            <Button
              onClick={() => setBackup((b) => !b)}
              size="xs"
              type="button"
              variant="outline"
            >
              {backup ? (
                <IconDeviceMobile data-icon="inline-start" />
              ) : (
                <IconKey data-icon="inline-start" />
              )}
              {backup ? "Use your app" : "Use a backup code"}
            </Button>
          </div>
          {backup ? (
            <InputGroup className="h-12">
              <InputGroupInput
                autoComplete="off"
                autoFocus
                className="text-center font-mono text-xl"
                id="code"
                key={`backup-${attempts}`}
                name="code"
                required
              />
            </InputGroup>
          ) : (
            <OtpField autoFocus id="code" key={attempts} name="code" />
          )}
          <FieldDescription className="text-center">
            {backup
              ? "Enter one of the codes you saved. Each works once."
              : "Enter the 6-digit code from your authenticator app."}
          </FieldDescription>
        </Field>
      </form>
    </AuthShell>
  );
};
