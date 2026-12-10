import { IconCircleCheck, IconMoodSad } from "@tabler/icons-react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";

import { AuthShell } from "@/components/auth-shell";
import { CredentialForm } from "@/components/credentials/credential-form";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { notifyError } from "@/lib/errors";
import {
  fulfilSecretRequestFn,
  getSecretRequestFn,
} from "@/server/functions/requests";

const Notice = ({
  description,
  icon,
  title,
}: {
  description: string;
  icon: React.ReactNode;
  title: string;
}) => (
  <Empty>
    <EmptyHeader>
      <EmptyMedia variant="icon">{icon}</EmptyMedia>
      <EmptyTitle>{title}</EmptyTitle>
      <EmptyDescription>{description}</EmptyDescription>
    </EmptyHeader>
  </Empty>
);

const RequestPage = () => {
  const request = Route.useLoaderData();
  const { id } = Route.useParams();
  const fulfil = useServerFn(fulfilSecretRequestFn);
  const [sent, setSent] = useState(false);

  if (!request) {
    return (
      <AuthShell title="Send a secret">
        <Notice
          description="It may have expired or already been used. Ask for a new one."
          icon={<IconMoodSad />}
          title="This link isn't valid"
        />
      </AuthShell>
    );
  }

  if (sent) {
    return (
      <AuthShell title="Send a secret">
        <Notice
          description={`${request.requestedBy} can see it now. This link no longer works, so you can close this page.`}
          icon={<IconCircleCheck />}
          title="Sent securely"
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      description={`${request.requestedBy} at ${request.workspace} asked you for a login. It's encrypted on arrival and only their team can open it. This link works once.`}
      title="Send a secret"
    >
      {request.note ? (
        <blockquote className="text-muted-foreground mx-4 mt-4 border-l-2 pl-3 text-sm">
          {request.note}
        </blockquote>
      ) : null}
      <CredentialForm
        client={{
          defaults: {
            title: request.title ?? "",
            type: request.type ?? "login",
          },
          submit: async (answer) => {
            try {
              await fulfil({ data: { answer, token: id } });
              setSent(true);
            } catch (error) {
              notifyError(error);
            }
          },
        }}
        initialSecret={{}}
      />
    </AuthShell>
  );
};

export const Route = createFileRoute("/r/$id")({
  // An invalid link is an expected answer here, not an error page.
  loader: ({ params }) =>
    getSecretRequestFn({ data: { token: params.id } }).catch(() => null),
  component: RequestPage,
  head: () => ({ meta: [{ content: "noindex", name: "robots" }] }),
});
