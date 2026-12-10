import {
  IconDeviceDesktop,
  IconDeviceMobile,
  IconDeviceTablet,
  IconFolderPlus,
  IconShieldLock,
} from "@tabler/icons-react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";

import { LocalTime } from "@/components/local-time";
import { PageHeader, Section } from "@/components/page-header";
import { AddPasskeyButton, PasskeyList } from "@/components/security/passkeys";
import { TwoFactor } from "@/components/security/two-factor";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import { Switch } from "@/components/ui/switch";
import { UserAvatar } from "@/components/user-avatar";
import { notifyError, notifySuccess } from "@/lib/errors";
import { describeDevice } from "@/lib/user-agent";
import {
  getSecurityFn,
  listSessionsFn,
  revokeSessionFn,
} from "@/server/functions/session";
import { getSettingsFn, updateSettingsFn } from "@/server/functions/settings";

type SessionRow = Awaited<ReturnType<typeof listSessionsFn>>[number];

const DEVICE_ICONS = {
  desktop: IconDeviceDesktop,
  mobile: IconDeviceMobile,
  tablet: IconDeviceTablet,
};

const SessionItem = ({
  onRevoke,
  session,
}: {
  onRevoke: (id: string) => void;
  session: SessionRow;
}) => {
  const device = describeDevice(session.userAgent);
  const Icon = DEVICE_ICONS[device.kind];
  return (
    <Item variant="outline">
      <ItemMedia variant="icon">
        <Icon />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{device.label}</ItemTitle>
        <ItemDescription>
          Signed in <LocalTime date={session.createdAt} />
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        {session.current ? (
          <Badge variant="secondary">this device</Badge>
        ) : (
          <Button
            onClick={() => onRevoke(session.id)}
            size="sm"
            variant="ghost"
          >
            Revoke
          </Button>
        )}
      </ItemActions>
    </Item>
  );
};

const SessionsSection = ({ sessions }: { sessions: SessionRow[] }) => {
  const router = useRouter();
  const revokeSession = useServerFn(revokeSessionFn);

  const revoke = async (sessionId: string) => {
    try {
      await revokeSession({ data: { sessionId } });
      await router.invalidate();
      notifySuccess("Session revoked");
    } catch (error) {
      notifyError(error);
    }
  };

  return (
    <Section aside={`${sessions.length} signed in`} title="Sessions">
      <ItemGroup>
        {sessions.map((s) => (
          <SessionItem key={s.id} onRevoke={revoke} session={s} />
        ))}
      </ItemGroup>
    </Section>
  );
};

const SecuritySections = ({
  security,
}: {
  security: Awaited<ReturnType<typeof getSecurityFn>>;
}) => {
  const router = useRouter();
  const refresh = () => router.invalidate();
  return (
    <>
      {security.required ? (
        <Alert className="mb-10" variant="warning">
          <IconShieldLock />
          <AlertTitle>Secure your sign-in to continue</AlertTitle>
          <AlertDescription>
            This workspace requires a passkey or two-factor authentication. Add
            one below to open the vault.
          </AlertDescription>
        </Alert>
      ) : null}
      <Section
        aside={`${security.passkeys.length} added`}
        className="mb-10"
        title="Passkeys"
      >
        <PasskeyList onRemoved={refresh} passkeys={security.passkeys} />
        <div>
          <AddPasskeyButton onAdded={refresh} />
        </div>
      </Section>
      <Section
        aside={security.twoFactorEnabled ? "on" : "off"}
        className="mb-10"
        title="Two-factor authentication"
      >
        {security.hasPassword ? (
          <TwoFactor enabled={security.twoFactorEnabled} onChanged={refresh} />
        ) : (
          <p className="text-muted-foreground text-sm text-pretty">
            Authenticator codes protect password sign-in, and your account has
            no password. Add a passkey instead.
          </p>
        )}
      </Section>
    </>
  );
};

const SettingsPage = () => {
  const { security, sessions, settings } = Route.useLoaderData();
  const { user } = Route.useRouteContext();
  const router = useRouter();
  const update = useServerFn(updateSettingsFn);

  const save = async (patch: {
    membersCanCreateProjects?: boolean;
    requireStrongAuth?: boolean;
  }) => {
    try {
      await update({ data: patch });
      await router.invalidate();
      notifySuccess("Settings saved");
    } catch (error) {
      notifyError(error);
    }
  };

  return (
    <>
      <PageHeader title="Account settings" />
      <Section className="mb-10" title="Profile">
        <Item variant="outline">
          <ItemMedia>
            <UserAvatar className="size-10" user={user} />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>{user.name}</ItemTitle>
            <ItemDescription>{user.email}</ItemDescription>
          </ItemContent>
          <ItemActions>
            <Badge variant="secondary">{user.role}</Badge>
          </ItemActions>
        </Item>
      </Section>

      {user.role === "owner" ? (
        <Section className="mb-10" title="Workspace">
          <Item variant="outline">
            <ItemMedia variant="icon">
              <IconFolderPlus />
            </ItemMedia>
            <ItemContent>
              <ItemTitle id="members-create-label">
                Members can create projects
              </ItemTitle>
              <ItemDescription>
                When off, only owners and admins can create projects. Creators
                always manage their own projects.
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <Switch
                aria-labelledby="members-create-label"
                checked={settings.membersCanCreateProjects}
                onCheckedChange={(membersCanCreateProjects) =>
                  save({ membersCanCreateProjects })
                }
              />
            </ItemActions>
          </Item>
          <Item variant="outline">
            <ItemMedia variant="icon">
              <IconShieldLock />
            </ItemMedia>
            <ItemContent>
              <ItemTitle id="strong-auth-label">
                Require a passkey or two-factor
              </ItemTitle>
              <ItemDescription>
                Everyone must set one up before opening the vault. GitHub and
                Google sign-ins are not asked for a code.
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <Switch
                aria-labelledby="strong-auth-label"
                checked={settings.requireStrongAuth}
                onCheckedChange={(requireStrongAuth) =>
                  save({ requireStrongAuth })
                }
              />
            </ItemActions>
          </Item>
        </Section>
      ) : null}

      <SecuritySections security={security} />
      <SessionsSection sessions={sessions} />
    </>
  );
};

export const Route = createFileRoute("/_app/settings")({
  component: SettingsPage,
  loader: async () => {
    const [settings, sessions, security] = await Promise.all([
      getSettingsFn(),
      listSessionsFn(),
      getSecurityFn(),
    ]);
    return { security, sessions, settings };
  },
  head: () => ({ meta: [{ title: "Settings · Warpkey" }] }),
});
