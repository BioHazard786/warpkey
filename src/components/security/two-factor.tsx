import { useForm } from "@tanstack/react-form";
import { useState } from "react";
import type { FormEvent } from "react";
import { z } from "zod";

import { CopyButton } from "@/components/copy-button";
import { TextField } from "@/components/form-fields";
import { OtpField } from "@/components/security/otp-field";
import { Qr } from "@/components/security/qr";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "@/lib/auth-client";
import { notifyError, notifySuccess } from "@/lib/errors";

interface Setup {
  backupCodes: string[];
  totpURI: string;
}

const secretOf = (uri: string) => new URL(uri).searchParams.get("secret") ?? "";

/** Groups of four, as authenticator apps show a key. */
const grouped = (secret: string) => secret.replaceAll(/.{4}(?=.)/gu, "$& ");

const SetupStep = ({
  onCancel,
  onConfirmed,
  setup,
}: {
  onCancel: () => void;
  onConfirmed: () => Promise<unknown>;
  setup: Setup;
}) => {
  const secret = secretOf(setup.totpURI);
  // Bumped after a wrong code so the field starts empty again.
  const [attempts, setAttempts] = useState(0);
  const confirm = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code"));
    const { error } = await authClient.twoFactor.verifyTotp({ code });
    if (error) {
      notifyError(new Error(error.message ?? "Invalid code."));
      setAttempts((n) => n + 1);
      return;
    }
    notifySuccess("Two-factor authentication is on");
    await onConfirmed();
  };
  return (
    <form className="mx-auto w-full max-w-md" onSubmit={confirm}>
      <Card>
        <CardHeader>
          <CardTitle>Set up your authenticator</CardTitle>
          <CardDescription>
            Scan the QR code with your authenticator app, or enter the key by
            hand.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Qr
              alt="QR code for your authenticator app"
              className="self-center"
              value={setup.totpURI}
            />
            <Field>
              <div className="flex items-center justify-between gap-2">
                <FieldTitle>Setup key</FieldTitle>
                <CopyButton label="Copy setup key" value={secret} />
              </div>
              <output
                aria-label="Setup key"
                className="bg-muted/50 rounded-lg border p-3 text-center font-mono text-sm leading-relaxed"
                id="totp-key"
              >
                {grouped(secret)}
              </output>
              <FieldDescription>
                <a href={setup.totpURI}>
                  Open in an authenticator on this device
                </a>
              </FieldDescription>
            </Field>
            <Separator />
            <Field>
              <div className="flex items-center justify-between gap-2">
                <FieldTitle>Backup codes</FieldTitle>
                <CopyButton
                  label="Copy backup codes"
                  value={setup.backupCodes.join("\n")}
                />
              </div>
              <ul
                aria-label="Backup codes"
                className="bg-muted/50 grid grid-cols-2 gap-y-1.5 rounded-lg border p-3 text-center font-mono text-sm"
              >
                {setup.backupCodes.map((code) => (
                  <li key={code}>{code}</li>
                ))}
              </ul>
              <FieldDescription>
                Save these now: they are not shown again. Each works once if you
                lose your phone.
              </FieldDescription>
            </Field>
            <Separator />
            <Field>
              <FieldLabel htmlFor="totp-code">Verification code</FieldLabel>
              <OtpField id="totp-code" key={attempts} name="code" />
              <FieldDescription className="text-center">
                Enter the 6-digit code your app shows to finish.
              </FieldDescription>
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter>
          <Field>
            <Button className="w-full" type="submit">
              Confirm and turn on
            </Button>
            <Button onClick={onCancel} type="button" variant="ghost">
              Cancel
            </Button>
          </Field>
        </CardFooter>
      </Card>
    </form>
  );
};

/** Turn the authenticator-app code on or off; both ask for the password. */
export const TwoFactor = ({
  enabled,
  onChanged,
}: {
  enabled: boolean;
  onChanged: () => Promise<unknown>;
}) => {
  const [setup, setSetup] = useState<Setup>();
  const form = useForm({
    defaultValues: { password: "" },
    onSubmit: async ({ value }) => {
      if (enabled) {
        const { error } = await authClient.twoFactor.disable(value);
        if (error) {
          notifyError(new Error(error.message ?? "Couldn't turn it off."));
          return;
        }
        form.reset();
        notifySuccess("Two-factor authentication is off");
        await onChanged();
        return;
      }
      const { data, error } = await authClient.twoFactor.enable(value);
      if (error || !(data && "totpURI" in data)) {
        notifyError(new Error(error?.message ?? "Couldn't start setup."));
        return;
      }
      form.reset();
      setSetup(data);
    },
  });

  if (setup) {
    return (
      <SetupStep
        onCancel={() => setSetup(undefined)}
        onConfirmed={async () => {
          setSetup(undefined);
          await onChanged();
        }}
        setup={setup}
      />
    );
  }

  return (
    <form
      className="max-w-sm"
      onSubmit={(e) => {
        e.preventDefault();
        form.handleSubmit();
      }}
    >
      <FieldGroup>
        <form.Field name="password" validators={{ onBlur: z.string().min(1) }}>
          {(field) => (
            <TextField
              autoComplete="current-password"
              field={field}
              label="Confirm your password"
              type="password"
            />
          )}
        </form.Field>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <Field orientation="horizontal">
              <Button
                disabled={submitting}
                type="submit"
                variant={enabled ? "destructive" : "default"}
              >
                {submitting ? <Spinner data-icon="inline-start" /> : null}
                {enabled ? "Turn off two-factor" : "Set up two-factor"}
              </Button>
            </Field>
          )}
        </form.Subscribe>
      </FieldGroup>
    </form>
  );
};
