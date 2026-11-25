import {
  IconDeviceDesktop,
  IconDeviceMobile,
  IconDeviceTablet,
} from "@tabler/icons-react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
} from "@/components/ui/field";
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
import { formatDateTime } from "@/lib/credential-labels";
import { notifyError, notifySuccess } from "@/lib/errors";
import { describeDevice } from "@/lib/user-agent";
import { listSessionsFn, revokeSessionFn } from "@/server/functions/session";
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
          Signed in {formatDateTime(session.createdAt)}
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

const SessionsCard = ({ sessions }: { sessions: SessionRow[] }) => {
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
    <Card>
      <CardHeader>
        <CardTitle>Active sessions</CardTitle>
        <CardDescription>
          Devices currently signed in to your account.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ItemGroup>
          {sessions.map((s) => (
            <SessionItem key={s.id} onRevoke={revoke} session={s} />
          ))}
        </ItemGroup>
      </CardContent>
    </Card>
  );
};

const SettingsPage = () => {
  const { sessions, settings } = Route.useLoaderData();
  const { user } = Route.useRouteContext();
  const router = useRouter();
  const update = useServerFn(updateSettingsFn);

  const toggle = async (membersCanCreateProjects: boolean) => {
    try {
      await update({ data: { membersCanCreateProjects } });
      await router.invalidate();
      notifySuccess("Settings saved");
    } catch (error) {
      notifyError(error);
    }
  };

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <h1 className="text-lg font-semibold">Settings</h1>

      <Card>
        <CardHeader>
          <CardTitle>Your account</CardTitle>
          <CardDescription>
            {user.name} · {user.email}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Badge variant="secondary">{user.role}</Badge>
        </CardContent>
      </Card>

      {user.role === "owner" ? (
        <Card>
          <CardHeader>
            <CardTitle>Workspace</CardTitle>
          </CardHeader>
          <CardContent>
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor="members-create">
                  Members can create projects
                </FieldLabel>
                <FieldDescription>
                  When off, only owners and admins can create projects. Creators
                  always manage their own projects.
                </FieldDescription>
              </FieldContent>
              <Switch
                checked={settings.membersCanCreateProjects}
                id="members-create"
                onCheckedChange={toggle}
              />
            </Field>
          </CardContent>
        </Card>
      ) : null}

      <SessionsCard sessions={sessions} />
    </div>
  );
};

export const Route = createFileRoute("/_app/settings")({
  component: SettingsPage,
  loader: async () => {
    const [settings, sessions] = await Promise.all([
      getSettingsFn(),
      listSessionsFn(),
    ]);
    return { sessions, settings };
  },
});
