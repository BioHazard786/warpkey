import { IconMoodSad } from "@tabler/icons-react";
import { useForm } from "@tanstack/react-form";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { AuthShell } from "@/components/auth-shell";
import { EmptyState } from "@/components/empty-state";
import { TextField } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { notifyError, notifySuccess } from "@/lib/errors";
import { completeReset, getReset } from "@/server/functions/onboarding";

const ResetPage = () => {
  const account = Route.useLoaderData();
  const { token } = Route.useParams();
  const router = useRouter();
  const reset = useServerFn(completeReset);
  const form = useForm({
    defaultValues: { password: "" },
    onSubmit: async ({ value }) => {
      try {
        await reset({ data: { password: value.password, token } });
        notifySuccess("Password updated", "Sign in with your new password.");
        await router.navigate({ to: "/login" });
      } catch (error) {
        notifyError(error);
      }
    },
  });

  if (!account) {
    return (
      <AuthShell bare title="Reset password">
        <EmptyState
          description="It may have expired or already been used. Ask an admin for a new one."
          icon={<IconMoodSad />}
          title="This link isn't valid"
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      description={`Choose a new password for ${account.email}.`}
      title="Reset password"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          form.handleSubmit();
        }}
      >
        <FieldGroup>
          <form.Field
            name="password"
            validators={{ onBlur: z.string().min(10) }}
          >
            {(field) => (
              <TextField
                description="At least 10 characters. All other sessions will be signed out."
                field={field}
                label="New password"
                type="password"
              />
            )}
          </form.Field>
          <form.Subscribe selector={(s) => s.isSubmitting}>
            {(submitting) => (
              <Button disabled={submitting} type="submit">
                {submitting ? <Spinner data-icon="inline-start" /> : null}
                Update password
              </Button>
            )}
          </form.Subscribe>
        </FieldGroup>
      </form>
    </AuthShell>
  );
};

export const Route = createFileRoute("/reset/$token")({
  component: ResetPage,
  loader: ({ params }) => getReset({ data: { token: params.token } }),
});
