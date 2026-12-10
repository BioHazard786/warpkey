import { IconUser } from "@tabler/icons-react";
import { useForm } from "@tanstack/react-form";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { AuthShell } from "@/components/auth-shell";
import { TextField } from "@/components/form-fields";
import { OAuthButtons } from "@/components/oauth-buttons";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { notifyError } from "@/lib/errors";
import { signUpOwner, stashSetupForOAuth } from "@/server/functions/onboarding";
import { getPublicConfig } from "@/server/functions/session";

const SetupPage = () => {
  const { config } = Route.useLoaderData();
  const router = useRouter();
  const signUp = useServerFn(signUpOwner);
  const stash = useServerFn(stashSetupForOAuth);
  const form = useForm({
    defaultValues: { email: "", name: "", password: "", setupToken: "" },
    onSubmit: async ({ value }) => {
      try {
        await signUp({
          data: { ...value, setupToken: value.setupToken || undefined },
        });
        await router.navigate({ to: "/welcome" });
      } catch (error) {
        notifyError(error);
      }
    },
  });

  return (
    <AuthShell
      description="Create the owner account. This page locks as soon as it's used."
      title="Set up Warpkey"
    >
      <div className="flex flex-col gap-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            form.handleSubmit();
          }}
        >
          <FieldGroup>
            <form.Field name="name" validators={{ onBlur: z.string().min(1) }}>
              {(field) => (
                <TextField field={field} icon={<IconUser />} label="Name" />
              )}
            </form.Field>
            <form.Field name="email" validators={{ onBlur: z.email() }}>
              {(field) => (
                <TextField field={field} label="Email" type="email" />
              )}
            </form.Field>
            <form.Field
              name="password"
              validators={{ onBlur: z.string().min(10) }}
            >
              {(field) => (
                <TextField
                  description="At least 10 characters."
                  field={field}
                  label="Password"
                  type="password"
                />
              )}
            </form.Field>
            {config.setupTokenRequired ? (
              <form.Field name="setupToken">
                {(field) => (
                  <TextField
                    description="The SETUP_TOKEN secret set on this deployment."
                    field={field}
                    label="Setup token"
                  />
                )}
              </form.Field>
            ) : null}
            <form.Subscribe selector={(s) => s.isSubmitting}>
              {(submitting) => (
                <Button disabled={submitting} type="submit">
                  {submitting ? <Spinner data-icon="inline-start" /> : null}
                  Create owner account
                </Button>
              )}
            </form.Subscribe>
          </FieldGroup>
        </form>
        <OAuthButtons
          beforeSignIn={() =>
            stash({
              data: {
                setupToken: form.getFieldValue("setupToken") || undefined,
              },
            })
          }
          config={config}
        />
      </div>
    </AuthShell>
  );
};

export const Route = createFileRoute("/setup")({
  component: SetupPage,
  loader: async () => {
    const config = await getPublicConfig();
    if (!config.needsSetup) {
      throw redirect({ to: "/login" });
    }
    return { config };
  },
  head: () => ({ meta: [{ title: "Set up · Warpkey" }] }),
});
