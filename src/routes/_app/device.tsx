import { IconCircleCheck, IconCircleX, IconLinkOff } from "@tabler/icons-react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "@/lib/auth-client";
import { DEVICE_CLIENTS } from "@/lib/device-clients";
import { userCodeFrom } from "@/lib/device-link";
import { notifyError } from "@/lib/errors";

type Status = "approved" | "checking" | "denied" | "gone" | "pending";

const OUTCOMES = {
  approved: {
    description: "Go back to the app. It signs in within a few seconds.",
    icon: <IconCircleCheck />,
    title: "Approved",
  },
  denied: {
    description: "That request was refused and can't be used.",
    icon: <IconCircleX />,
    title: "Denied",
  },
  gone: {
    description:
      "It may have expired or already been used. Start again in the app.",
    icon: <IconLinkOff />,
    title: "That code isn't waiting",
  },
};

const EnterCode = () => {
  const router = useRouter();
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const code = userCodeFrom(new FormData(e.currentTarget).get("code"));
    if (!code) {
      notifyError(new Error("A code is eight letters."));
      return;
    }
    await router.navigate({ search: { user_code: code }, to: "/device" });
  };
  return (
    <form className="flex max-w-sm flex-col gap-3" onSubmit={submit}>
      <Field>
        <FieldLabel htmlFor="code">Code from the app</FieldLabel>
        <Input autoComplete="off" autoFocus id="code" name="code" required />
        <FieldDescription>
          Choose “Approve from web” in the Android app or the browser extension
          to get one.
        </FieldDescription>
      </Field>
      <Button className="self-start" type="submit">
        Continue
      </Button>
    </form>
  );
};

const Approval = ({ code }: { code: string }) => {
  const [status, setStatus] = useState<Status>("checking");
  const [client, setClient] = useState("");
  const [busy, setBusy] = useState(false);

  // Opening the page claims the code for this account; only then can it be approved.
  useEffect(() => {
    let cancelled = false;
    const claim = async () => {
      const { data } = await authClient.device({ query: { user_code: code } });
      if (!cancelled) {
        // `client_id` comes back only to the account holding the claim.
        const pending = data?.status === "pending" && "client_id" in data;
        setStatus(pending ? "pending" : "gone");
        if (pending) {
          setClient(DEVICE_CLIENTS[String(data.client_id)] ?? "An app");
        }
      }
    };
    claim().catch(notifyError);
    return () => {
      cancelled = true;
    };
  }, [code]);

  const answer = async (approve: boolean) => {
    setBusy(true);
    try {
      const { error } = await (approve
        ? authClient.device.approve({ userCode: code })
        : authClient.device.deny({ userCode: code }));
      if (error) {
        setStatus("gone");
      } else {
        setStatus(approve ? "approved" : "denied");
      }
    } catch (error) {
      notifyError(error);
    }
    setBusy(false);
  };

  if (status === "checking") {
    return <Spinner />;
  }
  if (status !== "pending") {
    return (
      <EmptyState {...OUTCOMES[status]}>
        <Link className={buttonVariants({ variant: "outline" })} to="/">
          Back to projects
        </Link>
      </EmptyState>
    );
  }
  return (
    <div className="flex max-w-md flex-col gap-4">
      <p>{client} is asking to sign in as you.</p>
      <p className="font-mono text-3xl tracking-widest">
        {code.slice(0, 4)}-{code.slice(4)}
      </p>
      <Alert variant="destructive">
        <AlertDescription>
          Approving gives that device full access to your account. Only approve
          if you chose “Approve from web” on your own phone or browser just now
          and it shows this same code. If someone sent you this link, deny it.
        </AlertDescription>
      </Alert>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => answer(true)}>
          {busy ? <Spinner data-icon="inline-start" /> : null}
          Approve
        </Button>
        <Button disabled={busy} onClick={() => answer(false)} variant="outline">
          Deny
        </Button>
      </div>
    </div>
  );
};

const DevicePage = () => {
  const { user_code: code } = Route.useSearch();
  return (
    <>
      <PageHeader
        description="An app is asking to sign in as you."
        title="Approve a sign-in"
      />
      {code ? <Approval code={code} key={code} /> : <EnterCode />}
    </>
  );
};

export const Route = createFileRoute("/_app/device")({
  validateSearch: (
    search: Record<string, unknown>
  ): { user_code?: string } => ({
    user_code: userCodeFrom(search.user_code),
  }),
  component: DevicePage,
  head: () => ({ meta: [{ title: "Approve a sign-in · Warpkey" }] }),
});
