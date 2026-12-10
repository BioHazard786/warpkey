import { IconBrandGoogleFilled } from "@tabler/icons-react";

import { GithubIcon } from "@/components/brand-icons";
import { LastUsedFrame } from "@/components/last-used";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { authClient } from "@/lib/auth-client";
import { notifyError } from "@/lib/errors";
import type { LastMethod } from "@/lib/sign-in-methods";

type Provider = "github" | "google";

const PROVIDERS = [
  { Icon: IconBrandGoogleFilled, id: "google", label: "Google" },
  { Icon: GithubIcon, id: "github", label: "GitHub" },
] as const;

interface Props {
  config: { github: boolean; google: boolean };
  /** Runs before redirecting (e.g. to stash an invite token in a cookie). */
  beforeSignIn?: () => Promise<unknown>;
  /** The method this browser signed in with last time; it floats to the top with a badge. */
  lastMethod?: LastMethod | null;
  /** Where an existing user lands afterwards. */
  next?: string;
}

export const OAuthButtons = ({
  beforeSignIn,
  config,
  lastMethod,
  next = "/",
}: Props) => {
  const enabled = PROVIDERS.filter(({ id }) => config[id]).toSorted(
    (a, b) => Number(b.id === lastMethod) - Number(a.id === lastMethod)
  );
  if (enabled.length === 0) {
    return null;
  }
  const start = async (provider: Provider) => {
    try {
      await beforeSignIn?.();
      await authClient.signIn.social({
        callbackURL: next,
        newUserCallbackURL: "/welcome",
        provider,
      });
    } catch (error) {
      notifyError(error);
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="relative -my-2 h-5 text-xs group-data-[variant=outline]/field-group:-mb-2">
        <Separator className="absolute inset-0 top-1/2" />
        <span
          className="bg-card text-muted-foreground relative mx-auto block w-fit px-2"
          data-slot="field-separator-content"
        >
          Or continue with
        </span>
      </div>
      <div className="flex flex-col gap-3">
        {enabled.map(({ Icon, id, label }) => (
          <LastUsedFrame active={id === lastMethod} key={id}>
            <Button
              className="w-full"
              onClick={() => start(id)}
              type="button"
              variant="outline"
            >
              <Icon data-icon="inline-start" />
              {label}
            </Button>
          </LastUsedFrame>
        ))}
      </div>
    </div>
  );
};
