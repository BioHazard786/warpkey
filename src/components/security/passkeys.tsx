import { IconFingerprint, IconTrash } from "@tabler/icons-react";
import { useState } from "react";

import { LocalTime } from "@/components/local-time";
import { Button } from "@/components/ui/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "@/lib/auth-client";
import { notifyError, notifySuccess } from "@/lib/errors";
import { describeDevice } from "@/lib/user-agent";
import type { getSecurityFn } from "@/server/functions/session";

type Passkey = Awaited<ReturnType<typeof getSecurityFn>>["passkeys"][number];

/** Better Auth refuses passkey changes on a session older than a few minutes. */
const passkeyError = (error: { code?: string; message?: string }) =>
  new Error(
    error.code === "SESSION_NOT_FRESH"
      ? "For safety, sign out and sign in again, then retry."
      : (error.message ?? "That passkey change didn't work.")
  );

export const AddPasskeyButton = ({
  onAdded,
}: {
  onAdded: () => Promise<unknown>;
}) => {
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    try {
      const result = await authClient.passkey.addPasskey({
        name: describeDevice(navigator.userAgent).label,
      });
      setBusy(false);
      if (result.error) {
        notifyError(passkeyError(result.error));
        return;
      }
    } catch (error) {
      setBusy(false);
      notifyError(error);
      return;
    }
    notifySuccess("Passkey added");
    await onAdded();
  };
  return (
    <Button disabled={busy} onClick={add} type="button">
      {busy ? (
        <Spinner data-icon="inline-start" />
      ) : (
        <IconFingerprint data-icon="inline-start" />
      )}
      Add a passkey
    </Button>
  );
};

export const PasskeyList = ({
  onRemoved,
  passkeys,
}: {
  onRemoved: () => Promise<unknown>;
  passkeys: Passkey[];
}) => {
  const remove = async (id: string) => {
    const result = await authClient.passkey.deletePasskey({ id });
    if (result.error) {
      notifyError(passkeyError(result.error));
      return;
    }
    notifySuccess("Passkey removed");
    await onRemoved();
  };
  return (
    <ItemGroup>
      {passkeys.map((key) => (
        <Item key={key.id} variant="outline">
          <ItemMedia variant="icon">
            <IconFingerprint />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>{key.name ?? "Passkey"}</ItemTitle>
            {key.createdAt ? (
              <ItemDescription>
                Added <LocalTime date={key.createdAt} />
              </ItemDescription>
            ) : null}
          </ItemContent>
          <ItemActions>
            <Button
              aria-label={`Remove ${key.name ?? "passkey"}`}
              onClick={() => remove(key.id)}
              size="icon-sm"
              variant="ghost"
            >
              <IconTrash />
            </Button>
          </ItemActions>
        </Item>
      ))}
    </ItemGroup>
  );
};
