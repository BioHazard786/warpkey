import { createFileRoute, Link, useRouter } from "@tanstack/react-router";

import { PageHeader } from "@/components/page-header";
import { AddPasskeyButton } from "@/components/security/passkeys";
import { buttonVariants } from "@/components/ui/button";

/** Offered once, straight after someone creates their account. */
const WelcomePage = () => {
  const router = useRouter();
  return (
    <>
      <PageHeader
        description="Sign in with your fingerprint, face or device PIN instead of a password. You can also do this later in Settings."
        title="Add a passkey"
      />
      <div className="flex flex-wrap gap-2">
        <AddPasskeyButton onAdded={() => router.navigate({ to: "/" })} />
        <Link className={buttonVariants({ variant: "ghost" })} to="/">
          Skip for now
        </Link>
      </div>
    </>
  );
};

export const Route = createFileRoute("/_app/welcome")({
  component: WelcomePage,
  head: () => ({ meta: [{ title: "Welcome · Warpkey" }] }),
});
