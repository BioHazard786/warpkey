import { IconMoodSad, IconMoodX } from "@tabler/icons-react";
import { useForm } from "@tanstack/react-form";
import {
  createFileRoute,
  Link,
  redirect,
  useRouter,
} from "@tanstack/react-router";
import { z } from "zod";

import { AuthShell } from "@/components/auth-shell";
import { EmptyState } from "@/components/empty-state";
import { TextField } from "@/components/form-fields";
import { LastUsedFrame } from "@/components/last-used";
import { OAuthButtons } from "@/components/oauth-buttons";
import { CodeStep } from "@/components/security/code-step";
import { PasskeySignIn } from "@/components/security/passkey-sign-in";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "@/lib/auth-client";
import { afterSignIn, userCodeFrom } from "@/lib/device-link";
import { notifyError } from "@/lib/errors";
import { SIGNUP_DENIED } from "@/lib/signup-request";
import { getCurrentUser, getPublicConfig } from "@/server/functions/session";

/** Shown when an OAuth callback bounced back here with ?error=. */
const SignInProblem = ({ error }: { error: string }) => {
  const denied = error === SIGNUP_DENIED;
  return (
    <AuthShell bare title="Sign in">
      <EmptyState
        description={
          denied
            ? "Ask an admin for an invite, then open the invite link and sign in with the same email address it was sent to."
            : "Something went wrong while signing in. Please try again."
        }
        icon={denied ? <IconMoodSad /> : <IconMoodX />}
        title={denied ? "That account isn't invited" : "Sign-in didn't work"}
      >
        <Link
          className={buttonVariants({ variant: "outline" })}
          search={{}}
          to="/login"
        >
          Back to sign in
        </Link>
      </EmptyState>
    </AuthShell>
  );
};

const LoginPage = () => {
  const { config } = Route.useLoaderData();
  const { device, error: problem, step } = Route.useSearch();
  const router = useRouter();
  const next = afterSignIn(device);
  const form = useForm({
    defaultValues: { email: "", password: "" },
    onSubmit: async ({ value }) => {
      const { data, error } = await authClient.signIn.email(value);
      if (error) {
        notifyError(new Error(error.message ?? "Invalid email or password."));
        return;
      }
      if (data && "twoFactorRedirect" in data) {
        await router.navigate({
          search: { device, step: "2fa" },
          to: "/login",
        });
        return;
      }
      await router.navigate({ href: next });
    },
  });

  if (problem) {
    return <SignInProblem error={problem} />;
  }
  if (step) {
    return <CodeStep next={next} />;
  }

  return (
    <AuthShell
      description="Ask an admin for an invite link if you don't have an account."
      title="Sign in"
    >
      <div className="flex flex-col gap-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            form.handleSubmit();
          }}
        >
          <FieldGroup>
            <form.Field name="email" validators={{ onBlur: z.email() }}>
              {(field) => (
                <TextField
                  autoComplete="username webauthn"
                  field={field}
                  label="Email"
                  type="email"
                />
              )}
            </form.Field>
            <form.Field
              name="password"
              validators={{ onBlur: z.string().min(1) }}
            >
              {(field) => (
                <TextField field={field} label="Password" type="password" />
              )}
            </form.Field>
            <form.Subscribe selector={(s) => s.isSubmitting}>
              {(submitting) => (
                <LastUsedFrame active={config.lastMethod === "email"}>
                  <Button
                    className="w-full"
                    disabled={submitting}
                    type="submit"
                  >
                    {submitting ? <Spinner data-icon="inline-start" /> : null}
                    Sign in
                  </Button>
                </LastUsedFrame>
              )}
            </form.Subscribe>
          </FieldGroup>
        </form>
        <PasskeySignIn lastUsed={config.lastMethod === "passkey"} next={next} />
        <OAuthButtons
          config={config}
          lastMethod={config.lastMethod}
          next={next}
        />
      </div>
    </AuthShell>
  );
};

export const Route = createFileRoute("/login")({
  component: LoginPage,
  validateSearch: (
    search: Record<string, unknown>
  ): { device?: string; error?: string; step?: "2fa" } => ({
    device: userCodeFrom(search.device),
    error: typeof search.error === "string" ? search.error : undefined,
    step: search.step === "2fa" ? "2fa" : undefined,
  }),
  loader: async () => {
    if (await getCurrentUser()) {
      throw redirect({ to: "/" });
    }
    const config = await getPublicConfig();
    if (config.needsSetup) {
      throw redirect({ to: "/setup" });
    }
    return { config };
  },
  head: () => ({ meta: [{ title: "Sign in · Warpkey" }] }),
});
