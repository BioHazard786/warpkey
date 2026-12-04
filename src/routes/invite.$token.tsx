import { IconMoodSad, IconMail, IconUser } from "@tabler/icons-react";
import { useForm } from "@tanstack/react-form";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { AuthShell } from "@/components/auth-shell";
import { TextField } from "@/components/form-fields";
import { OAuthButtons } from "@/components/oauth-buttons";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { notifyError } from "@/lib/errors";
import {
  acceptInvite,
  getInvite,
  stashInviteForOAuth,
} from "@/server/functions/onboarding";
import { getPublicConfig } from "@/server/functions/session";

const InvalidLink = () => (
  <AuthShell title="Invitation">
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <IconMoodSad />
        </EmptyMedia>
        <EmptyTitle>This invite isn&apos;t valid</EmptyTitle>
        <EmptyDescription>
          It may have expired or already been used. Ask an admin for a new one.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  </AuthShell>
);

const InvitePage = () => {
  const { config, invite } = Route.useLoaderData();
  const { token } = Route.useParams();
  const router = useRouter();
  const accept = useServerFn(acceptInvite);
  const stash = useServerFn(stashInviteForOAuth);
  const form = useForm({
    defaultValues: { name: "", password: "" },
    onSubmit: async ({ value }) => {
      try {
        await accept({ data: { ...value, token } });
        await router.navigate({ to: "/welcome" });
      } catch (error) {
        notifyError(error);
      }
    },
  });

  if (!invite) {
    return <InvalidLink />;
  }

  return (
    <AuthShell
      description="Create your account to join the workspace."
      title="You're invited"
    >
      <div className="flex flex-col gap-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            form.handleSubmit();
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="invite-email">Email</FieldLabel>
              <InputGroup>
                <InputGroupAddon>
                  <IconMail />
                </InputGroupAddon>
                <InputGroupInput
                  disabled
                  id="invite-email"
                  value={invite.email}
                />
              </InputGroup>
            </Field>
            <form.Field name="name" validators={{ onBlur: z.string().min(1) }}>
              {(field) => (
                <TextField field={field} icon={<IconUser />} label="Name" />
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
            <form.Subscribe selector={(s) => s.isSubmitting}>
              {(submitting) => (
                <Button disabled={submitting} type="submit">
                  {submitting ? <Spinner data-icon="inline-start" /> : null}
                  Create account
                </Button>
              )}
            </form.Subscribe>
          </FieldGroup>
        </form>
        <OAuthButtons
          beforeSignIn={() => stash({ data: { token } })}
          config={config}
        />
      </div>
    </AuthShell>
  );
};

export const Route = createFileRoute("/invite/$token")({
  component: InvitePage,
  loader: async ({ params }) => ({
    config: await getPublicConfig(),
    invite: await getInvite({ data: { token: params.token } }),
  }),
});
